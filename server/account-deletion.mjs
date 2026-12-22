/**
 * Contract prototype. Not mounted or packaged with www; no Supabase adapter.
 * Enable only in synthetic harness. Real adapters require a reviewed retention
 * policy, a durable subject lock and a data-layer fence for issued JWTs.
 */
export function accountDeletionHandler({enabled = false, allowedOrigin, auth, proofs, operations} = {}) {
  const reply = (status, state, extra = {}) => Response.json({state, ...extra}, {
    status, headers: {'Cache-Control':'no-store', 'Referrer-Policy':'no-referrer'}
  });
  const bindingOf = session => ({subject:session.subject, sessionId:session.sessionId, purpose:'delete-own-account'});
  return async request => {
    if (enabled !== true) return reply(404, 'unavailable');
    if (request.method !== 'POST') return reply(405,'method-not-allowed');
    if (!allowedOrigin || request.headers.get('origin') !== allowedOrigin) return reply(403,'origin-not-allowed');
    if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return reply(415,'invalid-request');
    const bearer = request.headers.get('authorization');
    if (!bearer?.startsWith('Bearer ') || bearer.length > 8192) return reply(401,'sign-in-required');
    let input;
    try {
      const raw = await request.text();
      if (raw.length > 4096) return reply(413,'invalid-request');
      input = JSON.parse(raw);
    } catch { return reply(400,'invalid-request'); }
    const keys = {precheck:['action'], reauthenticate:['action','password'], confirm:['action','proof','confirmation']};
    if (!input || !Object.hasOwn(keys,input.action) || Object.keys(input).some(k => !keys[input.action].includes(k))) {
      return reply(400,'invalid-request');
    }
    try {
      // Must verify both authenticity and live session on the server, not just JWT exp.
      const session = await auth.activeSession(bearer.slice(7));
      if (!session?.subject || !session?.sessionId) return reply(401,'sign-in-required');
      const binding = bindingOf(session);
      if (input.action === 'precheck') {
        const {eligible} = await operations.inspect(binding.subject);
        return reply(eligible ? 200 : 409, eligible ? 'eligible' : 'not-ready');
      }
      if (input.action === 'reauthenticate') {
        if (typeof input.password !== 'string' || !input.password || input.password.length > 1024) return reply(400,'invalid-request');
        if (!(await operations.inspect(binding.subject)).eligible) return reply(409,'not-ready');
        // Rate limit by verified user/session. Any temporary Auth session must
        // be separate from, and must not replace or elevate, the normal client.
        if (!await auth.reauthenticate(binding, input.password)) return reply(403,'reauthentication-failed');
        const proof = await proofs.issue(binding, {ttlSeconds:300});
        return reply(200,'confirmation-required',{proof, expiresIn:300});
      }
      if (input.confirmation !== 'EXCLUIR' || typeof input.proof !== 'string' ||
          !/^[A-Za-z0-9_-]{16,256}$/.test(input.proof)) return reply(400,'invalid-request');
      // Adapter contract: durable atomic claim on proof + subject, check audience,
      // bound live session/expiry at claim, journal each step, and lock the
      // subject across different proofs. Recovery after fencing uses an
      // internal resumable operation, never a revoked browser session.
      const result = await proofs.executeOnce(binding, input.proof, async unit => {
        const eligible = await unit.run('eligibility', async () => (await operations.inspect(binding.subject)).eligible);
        if (!eligible) return 'not-ready';
        // The fence must reject old access JWTs on every account data path.
        // Each operation must be resumable using the same durable operation ID.
        await unit.run('fence', () => operations.fence(binding.subject, unit.id));
        await unit.run('revoke', () => operations.revokeRefreshSessions(binding.subject, unit.id));
        await unit.run('remove', () => operations.removeAccount(binding.subject, unit.id));
        return 'completed';
      });
      if (result === 'completed') return reply(200,'completed');
      if (result === 'pending') return reply(202,'pending');
      if (result === 'not-ready') return reply(409,'not-ready');
      return reply(403,'confirmation-invalid');
    } catch {
      // Never log bearer, password, proof or account details at this boundary.
      return reply(503,'unavailable');
    }
  };
}
