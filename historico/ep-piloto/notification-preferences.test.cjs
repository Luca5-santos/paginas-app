'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const vm = require('node:vm');

const source = name => readFileSync(resolve(__dirname, '../www', name), 'utf8');
const inlineScript = source('index.html').match(/<script>([\s\S]*?)<\/script>/)?.[1];
assert.ok(inlineScript, 'Script de configurações não encontrado');
assert.equal([...inlineScript.matchAll(/^init\(\);\r?$/gm)].length, 1);

const STREAK = "setAlert('streak',this.checked)";
const DAILY = 'setNotifOn(this.checked)';
const ACCOUNT_A = 'leitor-ep04-a';
const ACCOUNT_B = 'leitor-ep04-b';
const flushRender = () => new Promise(setImmediate);

function harness(t, {androidPermission, storage = new Map()} = {}) {
    let permission = androidPermission;
    let authChanged;
    const noOp = () => {};
    const sideEffects = [];
    const unexpected = name => () => {
        sideEffects.push(name);
        throw new Error('Efeito colateral inesperado: ' + name);
    };
    t.after(() => assert.deepEqual(sideEffects, []));

    const elements = new Map();
    function element(id) {
        if (!elements.has(id)) {
            const classes = new Set();
            const classList = {
                add: name => classes.add(name),
                remove: name => classes.delete(name),
                contains: name => classes.has(name),
                toggle(name, force = !classes.has(name)) {
                    if (force) classes.add(name);
                    else classes.delete(name);
                },
            };
            elements.set(id, {id, classList, style: {}, reset: noOp, querySelectorAll: () => []});
        }
        return elements.get(id);
    }

    const configBody = element('configBody');
    const permissionMarkup = /(<b id="notificationPermissionStatus">)[^<]*(<\/b>)/;
    const permissionStatus = {
        set textContent(value) {
            configBody.innerHTML = configBody.innerHTML.replace(permissionMarkup, `$1${value}$2`);
        },
    };
    const visibilityListeners = [];
    const document = {
        hidden: false,
        body: element('body'),
        documentElement: element('html'),
        getElementById(id) {
            if (id !== 'notificationPermissionStatus') return element(id);
            return permissionMarkup.test(configBody.innerHTML) ? permissionStatus : null;
        },
        querySelectorAll: selector => selector === '.page' ? [element('home'), element('config')] : [],
        addEventListener(name, listener) {
            if (name === 'visibilitychange') visibilityListeners.push(listener);
        },
    };

    const permissionRequests = [];
    const plugin = {
        requestPermissions: async () => {
            permissionRequests.push(permission);
            return {display: permission};
        },
        checkPermissions: async () => ({display: permission}),
        getPending: async () => ({notifications: []}),
        schedule: unexpected('LocalNotifications.schedule'),
        cancel: unexpected('LocalNotifications.cancel'),
    };
    const client = {
        auth: {onAuthStateChange(callback) { authChanged = callback; }},
        from: unexpected('consulta externa'),
    };
    const window = {
        localStorage: {
            getItem: key => storage.get(key) ?? null,
            setItem: (key, value) => storage.set(key, String(value)),
            removeItem: key => storage.delete(key),
        },
        readerRecovery: {createClient: () => client, mountRequest: noOp},
        addEventListener: noOp,
        scrollTo: noOp,
    };
    if (androidPermission !== undefined) {
        window.Capacitor = {
            isNativePlatform: () => true,
            getPlatform: () => 'android',
            Plugins: {LocalNotifications: plugin},
        };
    }
    const context = vm.createContext({
        window,
        document,
        navigator: {},
        structuredClone,
        fetch: unexpected('fetch'),
        setInterval: noOp,
        clearTimeout: noOp,
        // Only the mocked auth event runs. App sync and reminder timers stay inactive.
        setTimeout(callback, delay) { if (delay === 0) callback(); },
    });
    const run = script => vm.runInContext(script, context);
    // Load the real script with its startup disabled, and stub unrelated rendering.
    run(inlineScript.replace(/^init\(\);\r?$/m, ''));
    run('renderAll = () => {}; renderHome = () => {};');
    run(source('account.js'));
    assert.equal(typeof authChanged, 'function');

    function control(handler) {
        const html = element('configBody').innerHTML;
        const input = html.match(/<input\b[^>]*>/g).find(tag => tag.includes(`onchange="${handler}"`));
        assert.ok(input, 'Controle ausente: ' + handler);
        return input;
    }
    return {
        storage,
        permissionRequests,
        setPermission(value) { permission = value; },
        signIn(id) { authChanged('SIGNED_IN', {user: {id, email: `${id}@example.invalid`}}); },
        async reopenSettings() {
            run("showPage('home'); showPage('config');");
            await flushRender();
        },
        async returnFromSystemSettings(value) {
            document.hidden = true;
            visibilityListeners.forEach(listener => listener());
            permission = value;
            document.hidden = false;
            visibilityListeners.forEach(listener => listener());
            await flushRender();
        },
        set(handler, value) {
            control(handler);
            return run(`(function () { return ${handler}; }).call({checked: ${JSON.stringify(value)}})`);
        },
        checked(handler) { return /\schecked(?=[\s=>])/.test(control(handler)); },
        permissionLabel() {
            return configBody.innerHTML.match(/Permissão do aparelho: <b(?: [^>]*)?>([^<]*)<\/b>/)?.[1];
        },
        toast() { return element('toast').textContent; },
        saved(id) { return JSON.parse(storage.get(`reader:${id}:entrepaginas_data`)); },
    };
}

test('a categoria Sequência em risco pode ser desativada e reativada', async t => {
    const app = harness(t);
    app.signIn(ACCOUNT_A);
    await app.reopenSettings();
    assert.equal(app.checked(STREAK), true);

    app.set(STREAK, false);
    await app.reopenSettings();
    assert.equal(app.checked(STREAK), false);
    assert.equal(app.saved(ACCOUNT_A).alerts.streak, false);

    app.set(STREAK, true);
    await app.reopenSettings();
    assert.equal(app.checked(STREAK), true);
    assert.equal(app.saved(ACCOUNT_A).alerts.streak, true);
});

test('a opção desativada permanece após reabrir configurações e reiniciar a sessão local', async t => {
    const app = harness(t);
    app.signIn(ACCOUNT_A);
    await app.reopenSettings();
    app.set(STREAK, false);
    await app.reopenSettings();
    assert.equal(app.checked(STREAK), false);

    const reopened = harness(t, {storage: app.storage});
    reopened.signIn(ACCOUNT_A);
    await reopened.reopenSettings();
    assert.equal(reopened.checked(STREAK), false);
});

test('a troca de conta preserva a escolha de cada leitor', async t => {
    const app = harness(t);
    app.signIn(ACCOUNT_A);
    await app.reopenSettings();
    app.set(STREAK, false);

    app.signIn(ACCOUNT_B);
    await app.reopenSettings();
    assert.equal(app.checked(STREAK), true, 'B usa seu próprio padrão');
    app.set(STREAK, true);
    assert.equal(app.saved(ACCOUNT_B).alerts.streak, true);

    app.signIn(ACCOUNT_A);
    await app.reopenSettings();
    assert.equal(app.checked(STREAK), false, 'A recupera sua escolha desativada');
    assert.equal(app.saved(ACCOUNT_A).alerts.streak, false);
});

test('Android mantém o lembrete diário desligado quando a solicitação de permissão é negada', async t => {
    const app = harness(t, {androidPermission: 'denied'});
    app.signIn(ACCOUNT_A);
    await app.reopenSettings();
    await app.set(DAILY, true);
    assert.deepEqual(app.permissionRequests, ['denied']);
    assert.match(app.toast(), /Permissão negada/);
    await app.reopenSettings();
    assert.equal(app.checked(DAILY), false);
    assert.equal(app.saved(ACCOUNT_A).notif.on, false);
});

function assertDeliveryShownAsBlocked(app, handler) {
    const label = app.permissionLabel();
    const checked = app.checked(handler);
    // A saved preference may stay on if the screen explicitly says delivery is blocked.
    assert.ok(!checked || /negada|bloqueada|desativada/i.test(label ?? ''),
        `Com permissão negada, opção marcada=${checked} e indicador do aparelho=${JSON.stringify(label)}.`);
}

test('Android indica entrega bloqueada no alerta opcional com permissão negada', async t => {
    const app = harness(t, {androidPermission: 'denied'});
    app.signIn(ACCOUNT_A);
    await app.reopenSettings();
    app.set(STREAK, false);
    await app.set(STREAK, true);
    await app.reopenSettings();
    assertDeliveryShownAsBlocked(app, STREAK);
    assert.equal(app.checked(STREAK), true);
    assert.equal(app.saved(ACCOUNT_A).alerts.streak, true);
    assert.deepEqual(app.permissionRequests, []);
});

test('Android indica entrega bloqueada ao reabrir configurações após revogar a permissão', async t => {
    const app = harness(t, {androidPermission: 'granted'});
    app.signIn(ACCOUNT_A);
    await app.reopenSettings();
    await app.set(DAILY, true);
    assert.equal(app.checked(DAILY), true);
    assert.deepEqual(app.permissionRequests, ['granted']);

    app.setPermission('denied');
    await app.reopenSettings();
    assertDeliveryShownAsBlocked(app, DAILY);
    assert.equal(app.checked(DAILY), true);
    assert.equal(app.saved(ACCOUNT_A).notif.on, true);
});

test('Android atualiza a entrega no retorno do sistema sem alterar as preferências salvas', async t => {
    const app = harness(t, {androidPermission: 'granted'});
    app.signIn(ACCOUNT_A);
    await app.reopenSettings();
    await app.set(DAILY, true);
    const saved = app.saved(ACCOUNT_A);
    await flushRender();
    assert.match(app.permissionLabel(), /^concedida/);

    await app.returnFromSystemSettings('denied');
    assert.match(app.permissionLabel(), /O Android bloqueia a entrega/);
    assert.equal(app.checked(DAILY), true);
    assert.deepEqual(app.saved(ACCOUNT_A), saved);

    await app.returnFromSystemSettings('granted');
    assert.match(app.permissionLabel(), /^concedida/);
    assert.equal(app.checked(DAILY), true);
    assert.deepEqual(app.saved(ACCOUNT_A), saved);
    assert.deepEqual(app.permissionRequests, ['granted']);
});
