/*******************************************************************************

    uBlock Origin Lite - a comprehensive, MV3-compliant content blocker
    Copyright (C) 2022-present Raymond Hill

    This program is free software: you can redistribute it and/or modify
    it under the terms of the GNU General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.

    This program is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU General Public License for more details.

    You should have received a copy of the GNU General Public License
    along with this program.  If not, see {http://www.gnu.org/licenses/}.

    Home: https://github.com/gorhill/uBlock
*/

import {
    browser,
    localRead, localRemove, localWrite,
    runtime,
} from './ext.js';
import {
    rulesetConfig,
    saveRulesetConfig,
} from './config.js';
import {
    getFilteringModeDetails,
    setFilteringModeDetails,
} from './mode-manager.js';
import {
    addCustomFilters,
    getAllCustomFilters,
    getSandboxFilters,
    removeAllCustomFilters,
    setSandboxFilters,
} from './filter-manager.js';
import {
    setStrictBlockMode,
    updateUserRules,
} from './ruleset-manager.js';
import { setPopupBlockMode } from './prevent-popup.js';
import { registerContentScripts } from './scripting-manager.js';
import { ubolErr } from './debug.js';

/******************************************************************************/

const CHUNK_SIZE = 3500;
const MAX_TOTAL_BYTES = 92000;
const DEBOUNCE_MS = 1500;

let deviceId = '';
let lastAppliedHash = '';
let lastError = '';
let isApplyingRemote = false;
let pushTimer;

function hashString(str) {
    let h = 0x811c9dc5;
    for ( let i = 0; i < str.length; i++ ) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
}

async function ensureDeviceId() {
    if ( deviceId !== '' ) { return deviceId; }
    let id = await localRead('syncDeviceId');
    if ( typeof id !== 'string' || id === '' ) {
        id = crypto.randomUUID();
        await localWrite('syncDeviceId', id);
    }
    deviceId = id;
    return deviceId;
}

async function buildLocalSnapshot() {
    const [
        filteringModes,
        customFilters,
        sandboxFilters,
        userDnrRules,
    ] = await Promise.all([
        getFilteringModeDetails(true),
        getAllCustomFilters(),
        getSandboxFilters(),
        localRead('userDnrRules'),
    ]);
    return {
        autoReload: rulesetConfig.autoReload,
        showBlockedCount: rulesetConfig.showBlockedCount,
        strictBlockMode: rulesetConfig.strictBlockMode,
        popupBlockMode: rulesetConfig.popupBlockMode,
        developerMode: rulesetConfig.developerMode,
        enabledRulesets: rulesetConfig.enabledRulesets,
        filteringModes,
        customFilters,
        sandboxFilters: typeof sandboxFilters === 'string' ? sandboxFilters : '',
        userDnrRules: typeof userDnrRules === 'string' ? userDnrRules : '',
    };
}

export async function pushToSync(force = false) {
    if ( isApplyingRemote || !browser.storage?.sync ) { return false; }
    try {
        await ensureDeviceId();
        const snapshot = await buildLocalSnapshot();
        const json = JSON.stringify(snapshot);
        if ( json.length > MAX_TOTAL_BYTES ) {
            ubolErr('cloud-sync: payload exceeds Chrome sync quota');
            return false;
        }
        const hash = hashString(json);
        if ( !force && hash === lastAppliedHash ) { return false; }

        const prev = await browser.storage.sync.get('sync_meta');
        const prevChunks = prev?.sync_meta?.chunks || 0;

        const chunks = Math.ceil(json.length / CHUNK_SIZE) || 1;
        const payload = {};
        for ( let i = 0; i < chunks; i++ ) {
            payload[`sync_c${i}`] = json.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
        }
        const meta = {
            v: 1,
            ts: Date.now(),
            deviceId,
            hash,
            chunks,
        };
        payload.sync_meta = meta;

        await browser.storage.sync.set(payload);
        if ( prevChunks > chunks ) {
            const staleKeys = [];
            for ( let i = chunks; i < prevChunks; i++ ) {
                staleKeys.push(`sync_c${i}`);
            }
            await browser.storage.sync.remove(staleKeys);
        }
        lastAppliedHash = hash;
        lastError = '';
        await localWrite('syncLastTs', meta.ts);
        return true;
    } catch (err) {
        lastError = String(err);
        ubolErr(`cloud-sync/push: ${err}`);
        return false;
    }
}

export async function pullFromSync(handlers, force = false) {
    if ( !browser.storage?.sync ) { return false; }
    try {
        await ensureDeviceId();
        const { sync_meta: meta } = await browser.storage.sync.get('sync_meta');
        if ( !meta || typeof meta.chunks !== 'number' ) {
            return false;
        }
        const localTs = (await localRead('syncLastTs')) || 0;
        if ( !force ) {
            if ( meta.hash === lastAppliedHash ) { return false; }
            if ( meta.deviceId === deviceId && meta.ts <= localTs ) { return false; }
            if ( meta.ts <= localTs ) { return false; }
        }

        const keys = [];
        for ( let i = 0; i < meta.chunks; i++ ) {
            keys.push(`sync_c${i}`);
        }
        const bin = await browser.storage.sync.get(keys);
        let raw = '';
        for ( const k of keys ) {
            if ( typeof bin[k] !== 'string' ) { return false; }
            raw += bin[k];
        }
        if ( hashString(raw) !== meta.hash ) { return false; }

        const data = JSON.parse(raw);
        isApplyingRemote = true;
        try {
            if ( typeof data.autoReload === 'boolean' ) {
                rulesetConfig.autoReload = data.autoReload;
            }
            if ( typeof data.showBlockedCount === 'boolean' ) {
                rulesetConfig.showBlockedCount = data.showBlockedCount;
            }
            if ( typeof data.strictBlockMode === 'boolean' ) {
                rulesetConfig.strictBlockMode = data.strictBlockMode;
                await setStrictBlockMode(rulesetConfig.strictBlockMode);
            }
            if ( typeof data.popupBlockMode === 'boolean' ) {
                rulesetConfig.popupBlockMode = data.popupBlockMode;
                await setPopupBlockMode(rulesetConfig.popupBlockMode);
            }
            await saveRulesetConfig();
            if ( typeof data.developerMode === 'boolean' ) {
                await handlers.setDeveloperMode(data.developerMode);
            }
            if ( Array.isArray(data.enabledRulesets) ) {
                await handlers.applyRulesets(data.enabledRulesets);
            }
            if ( data.filteringModes && typeof data.filteringModes === 'object' ) {
                const fm = data.filteringModes;
                if ( Array.isArray(fm.none) || Array.isArray(fm.basic) || Array.isArray(fm.optimal) || Array.isArray(fm.complete) ) {
                    await setFilteringModeDetails(fm);
                }
            }
            await removeAllCustomFilters('*');
            if ( Array.isArray(data.customFilters) ) {
                for ( const [ hn, selectors ] of data.customFilters ) {
                    if ( typeof hn === 'string' && Array.isArray(selectors) && selectors.length !== 0 ) {
                        await addCustomFilters(hn, selectors);
                    }
                }
            }
            await setSandboxFilters(typeof data.sandboxFilters === 'string' ? data.sandboxFilters : '');
            if ( typeof data.userDnrRules === 'string' && data.userDnrRules.length !== 0 ) {
                await localWrite('userDnrRules', data.userDnrRules);
            } else {
                await localRemove('userDnrRules');
            }
            await updateUserRules();
            await registerContentScripts();
            lastAppliedHash = meta.hash;
            lastError = '';
            await localWrite('syncLastTs', meta.ts);
            return true;
        } finally {
            isApplyingRemote = false;
        }
    } catch (err) {
        lastError = String(err);
        ubolErr(`cloud-sync/pull: ${err}`);
        return false;
    }
}

export async function getSyncStatus() {
    const supported = Boolean(browser.storage?.sync);
    const extensionId = runtime.id || '';
    const lastSyncTs = (await localRead('syncLastTs')) || 0;
    if ( !supported ) {
        return { supported: false, extensionId, lastSyncTs, cloudMeta: null, cloudFilterCount: 0 };
    }
    try {
        const { sync_meta: cloudMeta = null } = await browser.storage.sync.get('sync_meta');
        let cloudFilterCount = 0;
        if ( cloudMeta && typeof cloudMeta.chunks === 'number' ) {
            const keys = [];
            for ( let i = 0; i < cloudMeta.chunks; i++ ) {
                keys.push(`sync_c${i}`);
            }
            const bin = await browser.storage.sync.get(keys);
            let raw = '';
            let complete = true;
            for ( const k of keys ) {
                if ( typeof bin[k] !== 'string' ) { complete = false; break; }
                raw += bin[k];
            }
            if ( complete && hashString(raw) === cloudMeta.hash ) {
                const data = JSON.parse(raw);
                if ( Array.isArray(data.customFilters) ) {
                    for ( const [ , selectors ] of data.customFilters ) {
                        if ( Array.isArray(selectors) ) {
                            cloudFilterCount += selectors.length;
                        }
                    }
                }
            }
        }
        return { supported: true, extensionId, lastSyncTs, cloudMeta, cloudFilterCount, lastError };
    } catch {
        return { supported: true, extensionId, lastSyncTs, cloudMeta: null, cloudFilterCount: 0, lastError };
    }
}

function isSyncableLocalKey(key) {
    return key === 'rulesetConfig' ||
        key === 'filteringModeDetails' ||
        key === 'sandboxFilters' ||
        key === 'userDnrRules' ||
        key.startsWith('site.');
}

export function registerCloudSyncListeners(isFullyInitialized, handlers) {
    if ( !browser.storage?.onChanged ) { return; }
    browser.storage.onChanged.addListener((changes, areaName) => {
        isFullyInitialized.then(async () => {
            await ensureDeviceId();
            if ( areaName === 'sync' ) {
                const hasSyncKey = Object.keys(changes).some(k => k.startsWith('sync_'));
                if ( !hasSyncKey ) { return; }
                if ( !isApplyingRemote ) {
                    await pullFromSync(handlers);
                }
                return;
            }
            if ( areaName === 'local' && !isApplyingRemote ) {
                if ( Object.keys(changes).some(isSyncableLocalKey) === false ) { return; }
                clearTimeout(pushTimer);
                pushTimer = self.setTimeout(() => { pushToSync(); }, DEBOUNCE_MS);
            }
        });
    });
}

export async function initCloudSync(handlers) {
    if ( !browser.storage?.sync ) { return; }
    await ensureDeviceId();
    await pullFromSync(handlers);
}
