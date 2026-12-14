// ============================================================================
// ⚖️ PEA SMART GRID — AUTOMATIC MULTI-NODE LOAD BALANCER & POOL MANAGER (v1.0.0)
// จัดการคลังโหนดย่อย (Worker Node Pool) + คำนวณโหลดผู้ใช้งานรายโหนด + จัดสรรกลุ่ม กฟส.
// ใหม่ลงโหนดว่างอัตโนมัติ และซิงค์ตาราง GroupNodes ขึ้นชีตหลัก (Master Node) โดยตรง
// ============================================================================
(function (root) {
    'use strict';

    const WORKER_POOL_STORAGE_KEY = 'elec_admin_worker_pool_v1';
    const SERVER_WORKER_POOL_CACHE_KEY = 'elec_server_worker_pool_cache_v1';
    const PENDING_GROUP_ROUTES_STORAGE_KEY = 'elec_admin_pending_group_routes_v1';
    const AUTO_ASSIGN_ENABLED_STORAGE_KEY = 'elec_admin_auto_assign_nodes_v1';
    const GAS_SAVED_NODES_STORAGE_KEY = 'elec_admin_gas_nodes_v1';

    const MASTER_NODE_ID = '__MASTER__';
    const RECOMMENDED_USERS_PER_NODE = 80;
    const MASTER_OVERHEAD_SCORE = 15;
    const GROUP_WEIGHT_SCORE = 5;

    // ========================================================================
    // 1. Pure Logic: URL Validators, Group Parsers & Deterministic Load Balancer
    // ========================================================================
    function extractDeploymentIdFromExecUrl(rawUrl) {
        const s = String(rawUrl || '').split('?')[0].split('#')[0].trim();
        const m = s.match(/\/s\/(AKfyc[A-Za-z0-9_-]{18,140})\/exec$/i);
        return m ? m[1] : '';
    }

    function normalizeGasExecUrl(rawUrl) {
        const clean = String(rawUrl || '').split('?')[0].split('#')[0].trim();
        if (!clean) return '';
        if (!/^https:\/\/script\.google\.com\/(?:a\/macros\/[^/]+\/|macros\/)s\/AKfyc[A-Za-z0-9_-]{18,140}\/exec$/i.test(clean)) {
            return '';
        }
        return clean;
    }

    function validateWorkerExecInput(rawInput, masterUrlOpt) {
        const s = String(rawInput || '').trim();
        if (!s) {
            return {
                ok: false,
                url: '',
                deploymentId: '',
                error: 'กรุณาวางลิงก์ Web App ที่ลงท้ายด้วย /exec ของโหนดย่อย'
            };
        }
        if (/\/dev(?:[?#]|$)/i.test(s)) {
            return {
                ok: false,
                url: '',
                deploymentId: '',
                error: 'ลิงก์ที่ลงท้ายด้วย /dev เป็นลิงก์ทดสอบชั่วคราว — กรุณาใช้ลิงก์ที่ลงท้ายด้วย /exec จากเมนู การทำให้ใช้งานได้ (Deploy)'
            };
        }
        if (/\/spreadsheets\/d\//i.test(s)) {
            return {
                ok: false,
                url: '',
                deploymentId: '',
                error: 'ลิงก์นี้เป็นลิงก์ไฟล์ Google Sheets — กรุณาวางลิงก์ Web App (https://script.google.com/macros/s/.../exec)'
            };
        }
        if (/\/home\/projects\//i.test(s) || (/^[A-Za-z0-9_-]{25,80}$/.test(s) && !/^AKfyc/i.test(s))) {
            return {
                ok: false,
                url: '',
                deploymentId: '',
                error: 'ข้อมูลนี้คือ Script ID — สำหรับผูกเส้นทางโหนดผู้ใช้งาน ต้องใช้ลิงก์ Web App ที่ลงท้ายด้วย /exec'
            };
        }
        if (/^AKfyc[A-Za-z0-9_-]{18,140}$/.test(s)) {
            const built = `https://script.google.com/macros/s/${s}/exec`;
            if (masterUrlOpt && areSameExecUrls(built, masterUrlOpt)) {
                return {
                    ok: false,
                    url: '',
                    deploymentId: '',
                    error: 'ลิงก์ /exec นี้ตรงกับโหนดหลัก (Master Node) อยู่แล้ว ไม่ต้องเพิ่มซ้ำในคลังโหนดย่อย'
                };
            }
            return { ok: true, url: built, deploymentId: s, error: '' };
        }
        const normalized = normalizeGasExecUrl(s);
        if (!normalized) {
            return {
                ok: false,
                url: '',
                deploymentId: '',
                error: 'รูปแบบลิงก์ /exec ไม่ถูกต้อง (ต้องขึ้นต้นด้วย https://script.google.com/macros/s/AKfyc... และลงท้ายด้วย /exec)'
            };
        }
        if (masterUrlOpt && areSameExecUrls(normalized, masterUrlOpt)) {
            return {
                ok: false,
                url: '',
                deploymentId: '',
                error: 'ลิงก์ /exec นี้เป็นของโหนดหลัก (Master Node) — กรุณาวางลิงก์ /exec ของโหนดย่อย (Worker Node)'
            };
        }
        return {
            ok: true,
            url: normalized,
            deploymentId: extractDeploymentIdFromExecUrl(normalized),
            error: ''
        };
    }

    function areSameExecUrls(urlA, urlB) {
        const cleanA = normalizeGasExecUrl(urlA);
        const cleanB = normalizeGasExecUrl(urlB);
        if (!cleanA || !cleanB) return false;
        const depA = extractDeploymentIdFromExecUrl(cleanA);
        const depB = extractDeploymentIdFromExecUrl(cleanB);
        if (depA && depB) return depA === depB;
        return cleanA === cleanB;
    }

    function fallbackNormalizePeaGroupName(rawGrp) {
        if (root.PeaCore && typeof root.PeaCore.normalizePeaGroupName === 'function') {
            return root.PeaCore.normalizePeaGroupName(rawGrp);
        }
        let g = String(rawGrp || '').replace(/[\r\n\t]+/g, ' ').trim().replace(/\s+/g, ' ');
        if (!g || g.toLowerCase() === 'admin' || g.toUpperCase() === 'ALL' || g === '__ADMIN_ALL__') return '';
        if (/[()[\]{}<>\\/]/u.test(g) || /^\d+$/.test(g)) return '';
        g = g.replace(/^(กฟ[ก-ฮ]{1,2})\.\s+/, '$1.');
        g = g.replace(/^(กฟ[สฟจตอยภผกนฉ])\s+/, '$1.');
        g = g.replace(/^(กฟ[สฟจตอยภผกนฉ])(?![.\s]|[ก-ฮ]\.|$)/, '$1.');
        return g.length > 60 ? g.substring(0, 60).trim() : g.trim();
    }

    function fallbackExtractUserGroup(rawUsername) {
        if (root.PeaCore && typeof root.PeaCore.getUserGroupName === 'function') {
            return root.PeaCore.getUserGroupName(rawUsername);
        }
        if (!rawUsername) return '';
        const s = String(rawUsername).replace(/\([^)]*\)/g, ' ').trim().replace(/\s+/g, ' ');
        if (!s || s.toLowerCase() === 'admin') return '';
        const peaMatch = s.match(/(กฟ(?:[ก-ฮ]{1,2}\.|[สฟจตอยภผกนฉ]\.?).*)$/);
        if (peaMatch) return fallbackNormalizePeaGroupName(peaMatch[1]);
        const numGroupMatch = s.match(/^(\d{3,12})\s*([ก-๙a-zA-Z].*)$/);
        if (numGroupMatch && !/^(?:นาย|นาง|น\.ส\.|นางสาว|คุณ|ช่าง)/.test(numGroupMatch[2])) {
            return fallbackNormalizePeaGroupName(numGroupMatch[2]);
        }
        const parts = s.split(/\s+/);
        if (parts.length > 1 && /^กฟ/.test(parts[parts.length - 1])) {
            return fallbackNormalizePeaGroupName(parts[parts.length - 1]);
        }
        return '';
    }

    function parseAccountRoleValue(rawRole) {
        return String(rawRole || 'user').split('::')[0].trim().toLowerCase() || 'user';
    }

    function buildWorkerNodePool(sources) {
        const src = sources || {};
        const masterUrl = normalizeGasExecUrl(src.masterUrl || '');
        const removedSet = new Set(
            (Array.isArray(src.removedUrls) ? src.removedUrls : [])
                .map((u) => extractDeploymentIdFromExecUrl(u) || normalizeGasExecUrl(u))
                .filter(Boolean)
        );

        const byKey = new Map();
        const upsertCandidate = (rawUrl, meta) => {
            const cleanUrl = normalizeGasExecUrl(rawUrl);
            if (!cleanUrl) return;
            if (masterUrl && areSameExecUrls(cleanUrl, masterUrl)) return;
            const depId = extractDeploymentIdFromExecUrl(cleanUrl) || cleanUrl;
            if (removedSet.has(depId) && !(meta && meta.forceKeep)) return;

            const existing = byKey.get(depId);
            const cleanLabel = String((meta && meta.label) || '').trim().slice(0, 60);
            const cleanScriptId = String((meta && meta.scriptId) || '').trim();
            if (!existing) {
                byKey.set(depId, {
                    url: cleanUrl,
                    deploymentId: depId,
                    label: cleanLabel,
                    scriptId: cleanScriptId,
                    enabled: meta && typeof meta.enabled === 'boolean' ? meta.enabled : true,
                    source: String((meta && meta.source) || 'discovered')
                });
            } else {
                if (cleanLabel && (!existing.label || meta.preferLabel)) {
                    existing.label = cleanLabel;
                }
                if (cleanScriptId && !existing.scriptId) {
                    existing.scriptId = cleanScriptId;
                }
                if (meta && typeof meta.enabled === 'boolean' && meta.preferEnabled) {
                    existing.enabled = meta.enabled;
                }
            }
        };

        // 1. User-saved Worker Pool (highest label/enabled priority)
        (Array.isArray(src.savedPool) ? src.savedPool : []).forEach((it) => {
            if (!it) return;
            const u = typeof it === 'string' ? it : it.url;
            upsertCandidate(u, {
                label: typeof it === 'object' ? it.label : '',
                scriptId: typeof it === 'object' ? it.scriptId : '',
                enabled: typeof it === 'object' && typeof it.enabled === 'boolean' ? it.enabled : true,
                preferLabel: true,
                preferEnabled: true,
                forceKeep: true,
                source: 'saved_pool'
            });
        });

        // 2. Saved Worker Node profiles from Apps Script Sync Studio
        (Array.isArray(src.gasSavedNodes) ? src.gasSavedNodes : []).forEach((it) => {
            if (!it || !it.isWorkerNode || !it.webAppUrl) return;
            upsertCandidate(it.webAppUrl, {
                label: it.label || '',
                scriptId: it.scriptId || '',
                source: 'gas_studio'
            });
        });

        // 3. Server-returned spare / known Worker Pool from Master Sheet GroupNodes
        (Array.isArray(src.serverWorkerPool) ? src.serverWorkerPool : []).forEach((it) => {
            const u = typeof it === 'string' ? it : (it && it.url);
            const lbl = typeof it === 'object' && it ? it.label : '';
            upsertCandidate(u, { label: lbl, source: 'master_sheet_pool' });
        });

        // 4. Active customWebAppUrl routes in GroupNodes
        const groupNodes = (src.groupNodes && typeof src.groupNodes === 'object') ? src.groupNodes : {};
        Object.values(groupNodes).forEach((entry) => {
            if (entry && entry.customWebAppUrl) {
                upsertCandidate(entry.customWebAppUrl, {
                    forceKeep: true,
                    source: 'active_route'
                });
            }
        });

        // 5. Pending unsaved assignments in UI
        const pending = (src.pendingAssignments && typeof src.pendingAssignments === 'object') ? src.pendingAssignments : {};
        Object.values(pending).forEach((targetUrl) => {
            if (targetUrl) {
                upsertCandidate(targetUrl, {
                    forceKeep: true,
                    source: 'pending_route'
                });
            }
        });

        const result = Array.from(byKey.values());
        result.forEach((item, idx) => {
            if (!item.label) {
                // Node 1 is Master Node, so Worker Nodes start numbering at Node 2
                item.label = `Worker โหนด ${idx + 2}`;
            }
        });
        return result;
    }

    function calculateEffectiveNodeScore(userCount, groupCount, isMaster) {
        return Number(userCount || 0) + (Number(groupCount || 0) * GROUP_WEIGHT_SCORE) + (isMaster ? MASTER_OVERHEAD_SCORE : 0);
    }

    function computeNodeLoadStats(options) {
        const opts = options || {};
        const normGrp = opts.normalizeGroupFn || fallbackNormalizePeaGroupName;
        const extractGrp = opts.extractUserGroupFn || fallbackExtractUserGroup;
        const masterUrl = normalizeGasExecUrl(opts.masterUrl || '');
        const groupNodes = (opts.groupNodes && typeof opts.groupNodes === 'object') ? opts.groupNodes : {};
        const pendingAssignments = (opts.pendingAssignments && typeof opts.pendingAssignments === 'object')
            ? opts.pendingAssignments
            : {};
        const users = Array.isArray(opts.users) ? opts.users : [];

        const workerPool = buildWorkerNodePool({
            masterUrl,
            savedPool: opts.workerPool,
            gasSavedNodes: opts.gasSavedNodes,
            serverWorkerPool: opts.serverWorkerPool,
            groupNodes,
            pendingAssignments,
            removedUrls: opts.removedUrls
        });

        const usersPerGroup = new Map();
        const allGroupsSet = new Set();

        (Array.isArray(opts.extraGroups) ? opts.extraGroups : []).forEach((g) => {
            const cg = normGrp(g);
            if (cg) allGroupsSet.add(cg);
        });
        Object.keys(groupNodes).forEach((g) => {
            const cg = normGrp(g);
            if (cg) allGroupsSet.add(cg);
        });
        Object.keys(pendingAssignments).forEach((g) => {
            const cg = normGrp(g);
            if (cg) allGroupsSet.add(cg);
        });

        users.forEach((u) => {
            if (!u || !u.username) return;
            const role = parseAccountRoleValue(u.role);
            const g = normGrp(extractGrp(u.username));
            if (g) {
                allGroupsSet.add(g);
                if (role !== 'admin') {
                    usersPerGroup.set(g, (usersPerGroup.get(g) || 0) + 1);
                }
            } else if (role !== 'admin') {
                const defG = 'กฟส.บึง';
                allGroupsSet.add(defG);
                usersPerGroup.set(defG, (usersPerGroup.get(defG) || 0) + 1);
            }
        });

        if (allGroupsSet.size === 0) {
            allGroupsSet.add('กฟส.บึง');
        }

        const nodes = [
            {
                nodeId: MASTER_NODE_ID,
                isMaster: true,
                url: '',
                masterExecUrl: masterUrl,
                deploymentId: extractDeploymentIdFromExecUrl(masterUrl),
                label: 'โหนดหลัก (Master)',
                enabled: true,
                groups: [],
                groupCount: 0,
                userCount: 0,
                capacityPct: 0,
                effectiveScore: 0
            },
            ...workerPool.map((w) => ({
                nodeId: w.deploymentId || w.url,
                isMaster: false,
                url: w.url,
                deploymentId: w.deploymentId,
                scriptId: w.scriptId || '',
                label: w.label,
                enabled: w.enabled !== false,
                source: w.source,
                groups: [],
                groupCount: 0,
                userCount: 0,
                capacityPct: 0,
                effectiveScore: 0
            }))
        ];

        const findNodeForExecUrl = (execUrl) => {
            const clean = normalizeGasExecUrl(execUrl);
            if (!clean || (masterUrl && areSameExecUrls(clean, masterUrl))) {
                return nodes[0];
            }
            const found = nodes.find((n) => !n.isMaster && areSameExecUrls(n.url, clean));
            return found || nodes[0];
        };

        const sortedGroups = Array.from(allGroupsSet).sort((a, b) => a.localeCompare(b, 'th'));
        const groupSummaries = [];
        const unhostedNewGroups = [];

        sortedGroups.forEach((grp) => {
            const serverEntry = groupNodes[grp] || null;
            const serverUrl = serverEntry && serverEntry.customWebAppUrl
                ? normalizeGasExecUrl(serverEntry.customWebAppUrl)
                : '';
            const hasPending = Object.prototype.hasOwnProperty.call(pendingAssignments, grp);
            const effectiveUrl = hasPending
                ? normalizeGasExecUrl(pendingAssignments[grp] || '')
                : serverUrl;

            const targetNode = findNodeForExecUrl(effectiveUrl);
            const uCount = usersPerGroup.get(grp) || 0;
            const hasExistingSheet = Boolean(serverEntry && String(serverEntry.spreadsheetId || '').trim());
            const isDefaultMasterBranch = grp === 'กฟส.บึง' && !effectiveUrl;

            targetNode.groups.push(grp);
            targetNode.groupCount += 1;
            targetNode.userCount += uCount;

            const isUnhostedNew = !hasExistingSheet && !effectiveUrl && !isDefaultMasterBranch && !hasPending;
            if (isUnhostedNew) {
                unhostedNewGroups.push(grp);
            }

            const normalizedServerEffective = (serverUrl && (!masterUrl || !areSameExecUrls(serverUrl, masterUrl)))
                ? serverUrl
                : '';
            const normalizedCurrentEffective = targetNode.isMaster ? '' : targetNode.url;

            groupSummaries.push({
                groupName: grp,
                userCount: uCount,
                assignedUrl: normalizedCurrentEffective,
                serverAssignedUrl: normalizedServerEffective,
                assignedNodeId: targetNode.nodeId,
                assignedLabel: targetNode.label,
                isMaster: targetNode.isMaster,
                hasExistingSheet,
                isUnhostedNew,
                isPendingChange: normalizedCurrentEffective !== normalizedServerEffective
            });
        });

        nodes.forEach((n) => {
            n.capacityPct = Math.min(100, Math.round((n.userCount / RECOMMENDED_USERS_PER_NODE) * 100));
            n.effectiveScore = calculateEffectiveNodeScore(n.userCount, n.groupCount, n.isMaster);
        });

        return {
            nodes,
            workerPool,
            groupSummaries,
            unhostedNewGroups
        };
    }

    function selectLeastLoadedNodeFromList(candidateNodes) {
        const enabledNodes = (Array.isArray(candidateNodes) ? candidateNodes : []).filter((n) => n && n.enabled !== false);
        if (enabledNodes.length === 0) return null;
        const sorted = enabledNodes.slice().sort((a, b) => {
            if (a.effectiveScore !== b.effectiveScore) return a.effectiveScore - b.effectiveScore;
            if (a.isMaster !== b.isMaster) return a.isMaster ? 1 : -1;
            if (a.groupCount !== b.groupCount) return a.groupCount - b.groupCount;
            if (a.userCount !== b.userCount) return a.userCount - b.userCount;
            return 0;
        });
        return sorted[0];
    }

    function pickBestNodeForNewGroup(options) {
        const opts = options || {};
        const normGrp = opts.normalizeGroupFn || fallbackNormalizePeaGroupName;
        const cleanTarget = normGrp(opts.targetGroup || '');
        const stats = computeNodeLoadStats(opts);

        if (cleanTarget) {
            const existingSummary = stats.groupSummaries.find((g) => g.groupName === cleanTarget);
            const hasExplicitPending = opts.pendingAssignments &&
                Object.prototype.hasOwnProperty.call(opts.pendingAssignments, cleanTarget);
            const serverEntry = opts.groupNodes && opts.groupNodes[cleanTarget];
            const isAlreadyAnchored = Boolean(
                existingSummary && (
                    hasExplicitPending ||
                    existingSummary.assignedUrl ||
                    existingSummary.hasExistingSheet ||
                    cleanTarget === 'กฟส.บึง' ||
                    (serverEntry && (serverEntry.spreadsheetId || serverEntry.customWebAppUrl))
                )
            );
            if (isAlreadyAnchored) {
                const currentNode = stats.nodes.find((n) => n.nodeId === existingSummary.assignedNodeId) || stats.nodes[0];
                return {
                    alreadyAssigned: true,
                    groupName: cleanTarget,
                    node: currentNode,
                    stats
                };
            }

            // Exclude cleanTarget's temporary count on Master if it was already in extraGroups/users unanchored
            const adjustedNodes = stats.nodes.map((n) => {
                if (existingSummary && n.nodeId === existingSummary.assignedNodeId) {
                    const nextGroups = Math.max(0, n.groupCount - 1);
                    const nextUsers = Math.max(0, n.userCount - existingSummary.userCount);
                    return Object.assign({}, n, {
                        groupCount: nextGroups,
                        userCount: nextUsers,
                        effectiveScore: calculateEffectiveNodeScore(nextUsers, nextGroups, n.isMaster)
                    });
                }
                return Object.assign({}, n);
            });
            const picked = selectLeastLoadedNodeFromList(adjustedNodes) || stats.nodes[0];
            return {
                alreadyAssigned: false,
                groupName: cleanTarget,
                node: picked,
                stats
            };
        }

        const picked = selectLeastLoadedNodeFromList(stats.nodes) || stats.nodes[0];
        return {
            alreadyAssigned: false,
            groupName: '',
            node: picked,
            stats
        };
    }

    function planAutoBalanceAssignments(options) {
        const opts = options || {};
        const mode = opts.mode === 'rebalance_all' ? 'rebalance_all' : 'new_only';
        const statsBefore = computeNodeLoadStats(opts);
        const enabledNodes = statsBefore.nodes.filter((n) => n.enabled !== false);
        if (enabledNodes.length === 0) {
            return {
                mode,
                assignments: {},
                changes: [],
                movedExistingDataGroups: [],
                statsBefore,
                statsAfter: statsBefore
            };
        }

        const runningNodes = enabledNodes.map((n) => ({
            nodeId: n.nodeId,
            isMaster: n.isMaster,
            url: n.isMaster ? '' : n.url,
            label: n.label,
            enabled: true,
            groupCount: 0,
            userCount: 0,
            effectiveScore: calculateEffectiveNodeScore(0, 0, n.isMaster)
        }));

        const findRunningNodeByUrl = (url) => {
            if (!url) return runningNodes.find((n) => n.isMaster) || runningNodes[0];
            return runningNodes.find((n) => !n.isMaster && areSameExecUrls(n.url, url)) || null;
        };

        const nextAssignments = {};
        const movableGroups = [];

        statsBefore.groupSummaries.forEach((gs) => {
            const keepPinnedInNewOnly = mode === 'new_only' && (
                Boolean(gs.assignedUrl && findRunningNodeByUrl(gs.assignedUrl)) ||
                gs.hasExistingSheet ||
                gs.groupName === 'กฟส.บึง'
            );
            const keepMasterDefaultInRebalance = mode === 'rebalance_all' &&
                opts.pinDefaultMasterBranch !== false &&
                gs.groupName === 'กฟส.บึง' &&
                !gs.assignedUrl;

            if (keepPinnedInNewOnly || keepMasterDefaultInRebalance) {
                const pinnedNode = findRunningNodeByUrl(gs.assignedUrl) || runningNodes[0];
                nextAssignments[gs.groupName] = pinnedNode.isMaster ? '' : pinnedNode.url;
                pinnedNode.groupCount += 1;
                pinnedNode.userCount += gs.userCount;
                pinnedNode.effectiveScore = calculateEffectiveNodeScore(
                    pinnedNode.userCount,
                    pinnedNode.groupCount,
                    pinnedNode.isMaster
                );
            } else {
                movableGroups.push(gs);
            }
        });

        // Largest-first greedy assignment (LPT) so heavier branches balance evenly
        movableGroups
            .slice()
            .sort((a, b) => (b.userCount - a.userCount) || a.groupName.localeCompare(b.groupName, 'th'))
            .forEach((gs) => {
                const chosen = selectLeastLoadedNodeFromList(runningNodes) || runningNodes[0];
                nextAssignments[gs.groupName] = chosen.isMaster ? '' : chosen.url;
                chosen.groupCount += 1;
                chosen.userCount += gs.userCount;
                chosen.effectiveScore = calculateEffectiveNodeScore(
                    chosen.userCount,
                    chosen.groupCount,
                    chosen.isMaster
                );
            });

        const changes = [];
        const movedExistingDataGroups = [];
        statsBefore.groupSummaries.forEach((gs) => {
            const afterUrl = Object.prototype.hasOwnProperty.call(nextAssignments, gs.groupName)
                ? nextAssignments[gs.groupName]
                : gs.assignedUrl;
            const changed = Boolean(
                (afterUrl || '') !== (gs.assignedUrl || '') &&
                !(afterUrl && gs.assignedUrl && areSameExecUrls(afterUrl, gs.assignedUrl))
            );
            if (changed) {
                const toNode = findRunningNodeByUrl(afterUrl) || runningNodes[0];
                changes.push({
                    groupName: gs.groupName,
                    userCount: gs.userCount,
                    fromUrl: gs.assignedUrl,
                    fromLabel: gs.assignedLabel,
                    toUrl: toNode.isMaster ? '' : toNode.url,
                    toLabel: toNode.label,
                    hasExistingSheet: gs.hasExistingSheet
                });
                if (gs.hasExistingSheet) {
                    movedExistingDataGroups.push(gs.groupName);
                }
            }
        });

        const statsAfter = computeNodeLoadStats(
            Object.assign({}, opts, { pendingAssignments: nextAssignments })
        );

        return {
            mode,
            assignments: nextAssignments,
            changes,
            movedExistingDataGroups,
            statsBefore,
            statsAfter
        };
    }

    const MAX_BRANCH_JOBS_QUOTA_CAP = 500;
    const MAX_BRANCH_TX_QUOTA_CAP = 400;

    function computeBranchQuotaMetrics(opts) {
        const o = opts && typeof opts === 'object' ? opts : {};
        const jobCap = Number(o.jobCap) > 0 ? Number(o.jobCap) : MAX_BRANCH_JOBS_QUOTA_CAP;
        const txCap = Number(o.txCap) > 0 ? Number(o.txCap) : MAX_BRANCH_TX_QUOTA_CAP;
        const delReg = (o.deletedRegistry && typeof o.deletedRegistry === 'object') ? o.deletedRegistry : {};
        const closedReg = (o.closedRegistry && typeof o.closedRegistry === 'object') ? o.closedRegistry : {};
        const outages = Array.isArray(o.outages) ? o.outages : [];
        const faults = Array.isArray(o.faults) ? o.faults : [];
        const txRecords = Array.isArray(o.txRecords) ? o.txRecords : [];
        const knownBranches = Array.isArray(o.knownBranches) ? o.knownBranches : [];

        const map = {};
        const ensureBr = (rawGrp) => {
            const g = fallbackNormalizePeaGroupName(rawGrp) || 'กฟส.บึง';
            if (!map[g]) {
                map[g] = {
                    groupName: g,
                    outageActive: 0,
                    outageDone: 0,
                    faultActive: 0,
                    faultDone: 0,
                    totalJobs: 0,
                    doneJobs: 0,
                    activeJobs: 0,
                    jobCap,
                    jobPct: 0,
                    txCount: 0,
                    txCap,
                    txPct: 0,
                    level: 'ok'
                };
            }
            return map[g];
        };

        knownBranches.forEach((b) => {
            const clean = fallbackNormalizePeaGroupName(b);
            if (clean) ensureBr(clean);
        });

        const isDoneReport = (item, idKey) => {
            const tr = (item && item.techReport && typeof item.techReport === 'object') ? item.techReport : (idKey ? closedReg[idKey] : null);
            return Boolean(tr && String(tr.status || '').includes('เสร็จสิ้น'));
        };

        outages.forEach((item) => {
            if (!item || typeof item !== 'object' || !item.dateTimeSaved || delReg[item.dateTimeSaved]) return;
            const rec = ensureBr(item.ownerGroup || item.group || fallbackExtractUserGroup(item.ownerUser || item.workerName) || 'กฟส.บึง');
            if (isDoneReport(item, item.dateTimeSaved)) rec.outageDone += 1;
            else rec.outageActive += 1;
        });

        faults.forEach((item) => {
            if (!item || typeof item !== 'object' || !item.timestamp || delReg[item.timestamp]) return;
            const rec = ensureBr(item.ownerGroup || item.group || fallbackExtractUserGroup(item.ownerUser || item.reporter) || 'กฟส.บึง');
            if (isDoneReport(item, item.timestamp)) rec.faultDone += 1;
            else rec.faultActive += 1;
        });

        txRecords.forEach((tx) => {
            if (!tx || typeof tx !== 'object' || tx.isDeleted) return;
            const rec = ensureBr(tx.ownerGroup || tx.group || tx.branch || 'กฟส.บึง');
            rec.txCount += 1;
        });

        const rows = Object.values(map).map((r) => {
            r.activeJobs = r.outageActive + r.faultActive;
            r.doneJobs = r.outageDone + r.faultDone;
            r.totalJobs = r.activeJobs + r.doneJobs;
            r.jobPct = Math.min(100, Math.round((r.totalJobs * 100) / jobCap));
            r.txPct = Math.min(100, Math.round((r.txCount * 100) / txCap));
            const peakPct = Math.max(r.jobPct, r.txPct);
            r.level = peakPct >= 95 ? 'critical' : (peakPct >= 80 ? 'warn' : 'ok');
            return r;
        });

        rows.sort((a, b) => (Math.max(b.jobPct, b.txPct) - Math.max(a.jobPct, a.txPct)) || (b.totalJobs - a.totalJobs) || a.groupName.localeCompare(b.groupName, 'th'));
        return rows;
    }

    const exportedApi = {
        MASTER_NODE_ID,
        RECOMMENDED_USERS_PER_NODE,
        MASTER_OVERHEAD_SCORE,
        GROUP_WEIGHT_SCORE,
        MAX_BRANCH_JOBS_QUOTA_CAP,
        MAX_BRANCH_TX_QUOTA_CAP,
        extractDeploymentIdFromExecUrl,
        normalizeGasExecUrl,
        validateWorkerExecInput,
        areSameExecUrls,
        buildWorkerNodePool,
        calculateEffectiveNodeScore,
        computeNodeLoadStats,
        computeBranchQuotaMetrics,
        pickBestNodeForNewGroup,
        planAutoBalanceAssignments
    };
    root.PeaNodeBalancer = exportedApi;

    if (typeof window === 'undefined' || typeof document === 'undefined') {
        return;
    }

    // ========================================================================
    // 2. Browser State, Persistence & Master Node Cloud Sync
    // ========================================================================
    let serverDiscoveredWorkerPool = (function loadInitialServerPoolCache() {
        try {
            const arr = JSON.parse(localStorage.getItem(SERVER_WORKER_POOL_CACHE_KEY) || '[]');
            return Array.isArray(arr) ? arr.map((u) => normalizeGasExecUrl(u)).filter(Boolean) : [];
        } catch (e) {
            return [];
        }
    })();
    let removedWorkerUrlsSession = [];
    let draftExtraGroups = [];
    let isBalancerPanelExpanded = false;
    let nodeHealthPingCache = {};
    let isScanningClusterHealth = false;
    let lastHealthScanTimeLabel = '';
    let isSavingRoutesToMaster = false;
    let inlineBalancerFeedback = null; // { level: 'ok'|'warn'|'error'|'info', text: '', needsMasterUpgrade?: boolean }

    function escHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function loadSavedWorkerPool() {
        try {
            const raw = localStorage.getItem(WORKER_POOL_STORAGE_KEY);
            const arr = JSON.parse(raw || '[]');
            if (!Array.isArray(arr)) return [];
            return arr
                .map((it) => {
                    const url = normalizeGasExecUrl(it && it.url);
                    if (!url) return null;
                    return {
                        url,
                        deploymentId: extractDeploymentIdFromExecUrl(url),
                        label: String((it && it.label) || '').trim().slice(0, 60),
                        scriptId: String((it && it.scriptId) || '').trim(),
                        enabled: it && typeof it.enabled === 'boolean' ? it.enabled : true
                    };
                })
                .filter(Boolean);
        } catch (e) {
            return [];
        }
    }

    function persistSavedWorkerPool(list) {
        try {
            const clean = (Array.isArray(list) ? list : [])
                .map((it) => {
                    const url = normalizeGasExecUrl(it && it.url);
                    if (!url) return null;
                    return {
                        url,
                        label: String((it && it.label) || '').trim().slice(0, 60),
                        scriptId: String((it && it.scriptId) || '').trim(),
                        enabled: it && typeof it.enabled === 'boolean' ? it.enabled : true
                    };
                })
                .filter(Boolean);
            localStorage.setItem(WORKER_POOL_STORAGE_KEY, JSON.stringify(clean));
        } catch (e) {}
    }

    function loadGasStudioSavedNodes() {
        try {
            const arr = JSON.parse(localStorage.getItem(GAS_SAVED_NODES_STORAGE_KEY) || '[]');
            return Array.isArray(arr) ? arr : [];
        } catch (e) {
            return [];
        }
    }

    function loadPendingGroupAssignments() {
        try {
            const obj = JSON.parse(localStorage.getItem(PENDING_GROUP_ROUTES_STORAGE_KEY) || '{}');
            if (!obj || typeof obj !== 'object') return {};
            const out = {};
            Object.entries(obj).forEach(([g, u]) => {
                const cg = fallbackNormalizePeaGroupName(g);
                if (!cg) return;
                out[cg] = u ? normalizeGasExecUrl(u) : '';
            });
            return out;
        } catch (e) {
            return {};
        }
    }

    function persistPendingGroupAssignments(mapObj) {
        try {
            const safe = (mapObj && typeof mapObj === 'object') ? mapObj : {};
            localStorage.setItem(PENDING_GROUP_ROUTES_STORAGE_KEY, JSON.stringify(safe));
        } catch (e) {}
    }

    function isAutoAssignNewGroupsEnabled() {
        try {
            const v = localStorage.getItem(AUTO_ASSIGN_ENABLED_STORAGE_KEY);
            return v === null ? true : v === 'true';
        } catch (e) {
            return true;
        }
    }

    function setAutoAssignNewGroupsEnabled(enabled) {
        try {
            localStorage.setItem(AUTO_ASSIGN_ENABLED_STORAGE_KEY, enabled ? 'true' : 'false');
        } catch (e) {}
        refreshAllNodeBalancerUI();
    }

    function getMasterApiUrl() {
        if (typeof window.getMasterCloudApiUrl === 'function') {
            return normalizeGasExecUrl(window.getMasterCloudApiUrl());
        }
        if (window.PeaCore && typeof window.PeaCore.getMasterCloudApiUrl === 'function') {
            return normalizeGasExecUrl(window.PeaCore.getMasterCloudApiUrl());
        }
        return '';
    }

    function readCachedGroupNodesFromCore() {
        try {
            if (window.PeaCore && typeof window.PeaCore.readCachedGroupNodesMap === 'function') {
                const fromCore = window.PeaCore.readCachedGroupNodesMap();
                if (fromCore && typeof fromCore === 'object') return fromCore;
            }
            const getRaw = (k) => (window.PeaCore && typeof window.PeaCore.rawStorageGet === 'function')
                ? window.PeaCore.rawStorageGet(k)
                : localStorage.getItem(k);
            const raw = getRaw('elec_group_nodes_route_map') || getRaw('elec_group_nodes_map');
            const parsed = JSON.parse(raw || '{}');
            return (parsed && typeof parsed === 'object') ? parsed : {};
        } catch (e) {
            return {};
        }
    }

    function readCurrentUsersList() {
        try {
            const raw = (window.PeaCore && typeof window.PeaCore.rawStorageGet === 'function')
                ? window.PeaCore.rawStorageGet('elec_user_accounts')
                : localStorage.getItem('elec_user_accounts');
            const parsed = JSON.parse(raw || '[]');
            return Array.isArray(parsed) ? parsed : [];
        } catch (e) {
            return [];
        }
    }

    function ingestServerNodeMetadata(serverData) {
        if (!serverData || typeof serverData !== 'object') return;
        if (Array.isArray(serverData.workerPool)) {
            const parsedPool = serverData.workerPool
                .map((u) => normalizeGasExecUrl(typeof u === 'string' ? u : (u && u.url)))
                .filter(Boolean);
            // Only overwrite cached pool when server sends a non-empty list OR current role is admin
            const isAdminNow = (window.PeaCore && typeof window.PeaCore.isCurrentUserAdmin === 'function')
                ? window.PeaCore.isCurrentUserAdmin()
                : (localStorage.getItem('elec_app_current_role') || '').split('::')[0] === 'admin';
            if (parsedPool.length > 0 || isAdminNow) {
                serverDiscoveredWorkerPool = parsedPool;
                try {
                    localStorage.setItem(SERVER_WORKER_POOL_CACHE_KEY, JSON.stringify(parsedPool));
                } catch (e) {}
            }
        }
        if (serverData.groupNodes && typeof serverData.groupNodes === 'object') {
            // Reconcile pending assignments only when the group actually exists on server with matching target URL
            const pending = loadPendingGroupAssignments();
            let changed = false;
            Object.keys(pending).forEach((grp) => {
                const hasSrvEntry = Object.prototype.hasOwnProperty.call(serverData.groupNodes, grp);
                if (!hasSrvEntry) return;
                const srvEntry = serverData.groupNodes[grp];
                const srvUrl = (srvEntry && srvEntry.customWebAppUrl) ? normalizeGasExecUrl(srvEntry.customWebAppUrl) : '';
                const pUrl = pending[grp] || '';
                if ((!srvUrl && !pUrl) || (srvUrl && pUrl && areSameExecUrls(srvUrl, pUrl))) {
                    delete pending[grp];
                    changed = true;
                }
            });
            if (changed) persistPendingGroupAssignments(pending);
        }
        refreshAllNodeBalancerUI();
    }

    function getLiveClusterStats(extraGroupsOpt) {
        const mergedExtra = Array.from(new Set([
            ...draftExtraGroups,
            ...(Array.isArray(extraGroupsOpt) ? extraGroupsOpt : [])
        ]));
        return computeNodeLoadStats({
            masterUrl: getMasterApiUrl(),
            workerPool: loadSavedWorkerPool(),
            gasSavedNodes: loadGasStudioSavedNodes(),
            serverWorkerPool: serverDiscoveredWorkerPool,
            groupNodes: readCachedGroupNodesFromCore(),
            pendingAssignments: loadPendingGroupAssignments(),
            removedUrls: removedWorkerUrlsSession,
            users: readCurrentUsersList(),
            extraGroups: mergedExtra
        });
    }

    function getNodeLabelForGroup(groupName) {
        const cleanGrp = fallbackNormalizePeaGroupName(groupName);
        if (!cleanGrp) return '';
        const stats = getLiveClusterStats([cleanGrp]);
        const found = stats.groupSummaries.find((g) => g.groupName === cleanGrp);
        if (!found) return 'โหนดหลัก (Master)';
        return found.assignedLabel;
    }

    function upsertWorkerInPool(entry) {
        const masterUrl = getMasterApiUrl();
        const check = validateWorkerExecInput(entry && entry.url, masterUrl);
        if (!check.ok) return check;

        const depId = check.deploymentId;
        removedWorkerUrlsSession = removedWorkerUrlsSession.filter((id) => id !== depId && id !== check.url);

        const list = loadSavedWorkerPool();
        const existingIdx = list.findIndex((it) => areSameExecUrls(it.url, check.url));
        const cleanLabel = String((entry && entry.label) || '').trim().slice(0, 60);
        const cleanScriptId = String((entry && entry.scriptId) || '').trim();

        if (existingIdx >= 0) {
            if (cleanLabel) list[existingIdx].label = cleanLabel;
            if (cleanScriptId) list[existingIdx].scriptId = cleanScriptId;
            list[existingIdx].url = check.url;
            list[existingIdx].enabled = true;
        } else {
            list.push({
                url: check.url,
                label: cleanLabel || `Worker โหนด ${list.length + 2}`,
                scriptId: cleanScriptId,
                enabled: true
            });
        }
        persistSavedWorkerPool(list);
        refreshAllNodeBalancerUI();
        return { ok: true, url: check.url, deploymentId: depId, list };
    }

    function removeWorkerFromPool(targetUrl) {
        const clean = normalizeGasExecUrl(targetUrl);
        if (!clean) return;
        const stats = getLiveClusterStats();
        const activeNode = stats.nodes.find((n) => !n.isMaster && areSameExecUrls(n.url, clean));
        if (activeNode && activeNode.groupCount > 0) {
            setBalancerFeedback(
                'warn',
                `โหนด "${activeNode.label}" ยังมีกลุ่มสังกัดใช้งานอยู่ (${activeNode.groups.join(', ')}) — กรุณาเปลี่ยนโหนดของกลุ่มดังกล่าวก่อนลบออกจากคลัง`
            );
            return;
        }
        const depId = extractDeploymentIdFromExecUrl(clean) || clean;
        if (!removedWorkerUrlsSession.includes(depId)) removedWorkerUrlsSession.push(depId);
        const next = loadSavedWorkerPool().filter((it) => !areSameExecUrls(it.url, clean));
        persistSavedWorkerPool(next);
        setBalancerFeedback('info', 'ลบโหนดย่อยออกจากคลังบนเครื่องนี้แล้ว (กด "บันทึกผังโหนดขึ้นชีตหลัก" เพื่อซิงค์คลังโหนดล่าสุด)');
        refreshAllNodeBalancerUI();
    }

    function applyLocalRouteCacheMirror(assignmentsMap) {
        if (!assignmentsMap || typeof assignmentsMap !== 'object') return;
        const currentCache = Object.assign({}, readCachedGroupNodesFromCore());
        Object.entries(assignmentsMap).forEach(([grp, execUrl]) => {
            const cg = fallbackNormalizePeaGroupName(grp);
            if (!cg) return;
            const prev = currentCache[cg] || { groupName: cg, spreadsheetId: '', sheetUrl: '' };
            currentCache[cg] = Object.assign({}, prev, {
                groupName: cg,
                customWebAppUrl: execUrl ? normalizeGasExecUrl(execUrl) : ''
            });
        });
        if (window.PeaCore && typeof window.PeaCore.updateGroupNodesCache === 'function') {
            window.PeaCore.updateGroupNodesCache(currentCache);
        } else {
            try {
                const jsonStr = JSON.stringify(currentCache);
                localStorage.setItem('elec_group_nodes_route_map', jsonStr);
                localStorage.setItem('elec_group_nodes_map', jsonStr);
            } catch (e) {}
        }
    }

    function resolveAssignmentForAccountSave(groupName, explicitNodeSelectorValue) {
        const cleanGrp = fallbackNormalizePeaGroupName(groupName);
        if (!cleanGrp) return { groupName: '', assignedUrl: '', assignedLabel: '' };

        const stats = getLiveClusterStats([cleanGrp]);
        const modeVal = String(explicitNodeSelectorValue || 'auto').trim();

        let targetNode = null;
        if (modeVal === MASTER_NODE_ID) {
            targetNode = stats.nodes[0];
        } else if (modeVal && modeVal !== 'auto') {
            targetNode = stats.nodes.find((n) => !n.isMaster && areSameExecUrls(n.url, modeVal)) || null;
        }

        if (!targetNode) {
            if (isAutoAssignNewGroupsEnabled()) {
                const picked = pickBestNodeForNewGroup({
                    masterUrl: getMasterApiUrl(),
                    workerPool: loadSavedWorkerPool(),
                    gasSavedNodes: loadGasStudioSavedNodes(),
                    serverWorkerPool: serverDiscoveredWorkerPool,
                    groupNodes: readCachedGroupNodesFromCore(),
                    pendingAssignments: loadPendingGroupAssignments(),
                    removedUrls: removedWorkerUrlsSession,
                    users: readCurrentUsersList(),
                    extraGroups: draftExtraGroups,
                    targetGroup: cleanGrp
                });
                targetNode = picked.node;
            } else {
                const existing = stats.groupSummaries.find((g) => g.groupName === cleanGrp);
                targetNode = existing
                    ? (stats.nodes.find((n) => n.nodeId === existing.assignedNodeId) || stats.nodes[0])
                    : stats.nodes[0];
            }
        }

        const assignedUrl = targetNode.isMaster ? '' : targetNode.url;
        const pending = loadPendingGroupAssignments();
        pending[cleanGrp] = assignedUrl;
        persistPendingGroupAssignments(pending);
        applyLocalRouteCacheMirror({ [cleanGrp]: assignedUrl });

        if (!draftExtraGroups.includes(cleanGrp)) {
            draftExtraGroups.push(cleanGrp);
        }
        return {
            groupName: cleanGrp,
            assignedUrl,
            assignedLabel: targetNode.label,
            isMaster: targetNode.isMaster
        };
    }

    function transferGroupRoute(oldGroupName, newGroupName) {
        const oldGrp = fallbackNormalizePeaGroupName(oldGroupName);
        const newGrp = fallbackNormalizePeaGroupName(newGroupName);
        if (!oldGrp || !newGrp || oldGrp === newGrp) return;

        const stats = getLiveClusterStats([oldGrp]);
        const oldSummary = stats.groupSummaries.find((g) => g.groupName === oldGrp);
        const inheritedUrl = oldSummary ? (oldSummary.assignedUrl || '') : '';

        const pending = loadPendingGroupAssignments();
        delete pending[oldGrp];
        pending[newGrp] = inheritedUrl;
        persistPendingGroupAssignments(pending);

        draftExtraGroups = draftExtraGroups.filter((g) => fallbackNormalizePeaGroupName(g) !== oldGrp);
        if (!draftExtraGroups.includes(newGrp)) draftExtraGroups.push(newGrp);

        const currentCache = Object.assign({}, readCachedGroupNodesFromCore());
        const oldCacheEntry = currentCache[oldGrp];
        if (oldCacheEntry && !oldCacheEntry.spreadsheetId) {
            delete currentCache[oldGrp];
        }
        if (!currentCache[newGrp]) {
            currentCache[newGrp] = {
                groupName: newGrp,
                spreadsheetId: '',
                sheetUrl: '',
                customWebAppUrl: inheritedUrl
            };
        } else {
            currentCache[newGrp] = Object.assign({}, currentCache[newGrp], { customWebAppUrl: inheritedUrl });
        }
        if (window.PeaCore && typeof window.PeaCore.updateGroupNodesCache === 'function') {
            window.PeaCore.updateGroupNodesCache(currentCache);
        } else {
            applyLocalRouteCacheMirror({ [newGrp]: inheritedUrl });
        }
        refreshAllNodeBalancerUI();
    }

    function buildSaveUsersRoutingPayload() {
        const stats = getLiveClusterStats();
        const pending = loadPendingGroupAssignments();
        const assignments = {};
        stats.groupSummaries.forEach((gs) => {
            // Do not stamp brand-new unhosted groups as '' (Master override) so server-side auto-balancer can assign them cleanly
            if (gs.isUnhostedNew && !Object.prototype.hasOwnProperty.call(pending, gs.groupName)) {
                return;
            }
            assignments[gs.groupName] = gs.assignedUrl || '';
        });
        Object.entries(pending).forEach(([grp, u]) => {
            const cg = fallbackNormalizePeaGroupName(grp);
            if (cg) assignments[cg] = u ? normalizeGasExecUrl(u) : '';
        });
        const workerPoolUrls = stats.workerPool
            .filter((w) => w.enabled !== false)
            .map((w) => w.url);
        return {
            groupNodeAssignments: assignments,
            workerPoolUrls,
            removedWorkerPoolUrls: removedWorkerUrlsSession.slice(),
            autoBalanceNewGroups: isAutoAssignNewGroupsEnabled()
        };
    }

    async function syncGroupNodeRoutesToMaster() {
        if (isSavingRoutesToMaster) return false;
        const Core = window.PeaCore;
        const isAdmin = Core && typeof Core.isCurrentUserAdmin === 'function'
            ? Core.isCurrentUserAdmin()
            : (localStorage.getItem('elec_app_current_role') || '').split('::')[0] === 'admin';
        if (!isAdmin) return false;

        const payloadMeta = buildSaveUsersRoutingPayload();
        applyLocalRouteCacheMirror(payloadMeta.groupNodeAssignments);

        isSavingRoutesToMaster = true;
        setBalancerFeedback('info', 'กำลังบันทึกผังโหนดและคลังโหนดย่อยขึ้นชีตหลัก (Master Node)...');
        renderBalancerPanelUI();

        try {
            if (Core && typeof Core.unlockCloudWrite === 'function') Core.unlockCloudWrite(20000);
            const masterUrl = (typeof window.getMasterCloudApiUrl === 'function')
                ? window.getMasterCloudApiUrl()
                : (Core && typeof Core.getMasterCloudApiUrl === 'function' ? Core.getMasterCloudApiUrl() : '');
            if (!masterUrl) {
                throw new Error('ไม่พบลิงก์ API ของโหนดหลัก');
            }

            const res = await fetch(masterUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify({
                    action: 'saveGroupNodes',
                    groupNodeAssignments: payloadMeta.groupNodeAssignments,
                    workerPoolUrls: payloadMeta.workerPoolUrls,
                    removedWorkerPoolUrls: payloadMeta.removedWorkerPoolUrls
                })
            });
            const data = await res.json();
            if (data && data.status === 'ok') {
                if (data.groupNodes && Core && typeof Core.updateGroupNodesCache === 'function') {
                    Core.updateGroupNodesCache(data.groupNodes);
                }
                persistPendingGroupAssignments({});
                removedWorkerUrlsSession = [];
                ingestServerNodeMetadata(data);
                setBalancerFeedback('ok', 'บันทึกผังโหนดลงแท็บ GroupNodes บนชีตหลัก และสั่งล้างแคชทุกโหนดเรียบร้อยแล้ว');
                if (typeof window.showToast === 'function') {
                    window.showToast('✅ ซิงค์ผังแบ่งโหนดขึ้นชีตหลักสำเร็จ');
                }
                return true;
            }
            const errMsg = String((data && data.message) || '');
            if (/Unknown action:\s*saveGroupNodes/i.test(errMsg)) {
                setBalancerFeedback(
                    'warn',
                    'บันทึกผังโหนดไว้ในเครื่องแล้ว — โหนดหลักยังเป็น Code.gs เวอร์ชัน v6.9.4 กรุณาอัปเดตโค้ดโหนดหลักเป็น v6.9.5 เพื่อเขียนแท็บ GroupNodes อัตโนมัติ',
                    true
                );
                return false;
            }
            throw new Error(errMsg || 'บันทึกผังโหนดไม่สำเร็จ');
        } catch (err) {
            setBalancerFeedback(
                'warn',
                `บันทึกผังโหนดไว้ในเครื่องแล้ว (รอซิงค์ขึ้นชีตหลักเมื่อออนไลน์: ${String((err && err.message) || err)})`
            );
            return false;
        } finally {
            isSavingRoutesToMaster = false;
            refreshAllNodeBalancerUI();
        }
    }

    // ========================================================================
    // 3. UI Controls inside Admin User Management Modal
    // ========================================================================
    function setBalancerFeedback(level, text, needsMasterUpgrade) {
        inlineBalancerFeedback = text
            ? { level, text, needsMasterUpgrade: Boolean(needsMasterUpgrade) }
            : null;
        renderBalancerPanelUI();
    }

    function getDraftNewUserTargetGroup() {
        const customVal = document.getElementById('newAccountCustomGroupInput')?.value || '';
        const selectVal = document.getElementById('newAccountGroupSelect')?.value || '';
        const rawUser = document.getElementById('newAccountUsername')?.value || '';
        const fromUser = fallbackExtractUserGroup(rawUser);
        return fallbackNormalizePeaGroupName(fromUser || customVal || selectVal || '');
    }

    function renderNewAccountNodeSelectorAndPreview() {
        const sel = document.getElementById('newAccountNodeTargetSelect');
        const hint = document.getElementById('newAccountAutoNodePreview');
        if (!sel && !hint) return;

        const targetGrp = getDraftNewUserTargetGroup();
        const stats = getLiveClusterStats(targetGrp ? [targetGrp] : []);

        if (sel) {
            const curVal = sel.value || 'auto';
            const optionsHtml = [
                `<option value="auto" ${curVal === 'auto' ? 'selected' : ''}>จัดสรรโหนดอัตโนมัติ (แนะนำ)</option>`,
                `<option value="${MASTER_NODE_ID}" ${curVal === MASTER_NODE_ID ? 'selected' : ''}>โหนดหลัก (Master) · ${stats.nodes[0].groupCount} กลุ่ม · ${stats.nodes[0].userCount} คน</option>`,
                ...stats.nodes.slice(1).map((n) => {
                    const isSel = curVal !== 'auto' && curVal !== MASTER_NODE_ID && areSameExecUrls(curVal, n.url);
                    return `<option value="${escHtml(n.url)}" ${isSel ? 'selected' : ''}>${escHtml(n.label)} · ${n.groupCount} กลุ่ม · ${n.userCount} คน</option>`;
                })
            ].join('');
            sel.innerHTML = optionsHtml;
        }

        if (hint) {
            const chosenMode = sel ? (sel.value || 'auto') : 'auto';
            if (chosenMode === MASTER_NODE_ID) {
                hint.textContent = 'กำหนดเอง: บันทึกกลุ่มนี้ไว้ที่ โหนดหลัก (Master)';
                hint.className = 'text-[11px] text-slate-600 font-medium tabular-nums';
                return;
            }
            if (chosenMode !== 'auto') {
                const chosenNode = stats.nodes.find((n) => !n.isMaster && areSameExecUrls(n.url, chosenMode));
                hint.textContent = chosenNode
                    ? `กำหนดเอง: ผูกกลุ่มนี้เข้ากับ ${chosenNode.label} (${chosenNode.groupCount} กลุ่ม · ${chosenNode.userCount} คน)`
                    : 'กำหนดเอง: เลือกโหนดย่อยปลายทางแล้ว';
                hint.className = 'text-[11px] text-indigo-700 font-semibold tabular-nums';
                return;
            }

            if (!isAutoAssignNewGroupsEnabled()) {
                hint.textContent = 'โหมดแบ่งโหนดอัตโนมัติปิดอยู่ — กลุ่มใหม่จะใช้โหนดหลักเป็นค่าเริ่มต้น';
                hint.className = 'text-[11px] text-slate-500 font-medium';
                return;
            }

            const picked = pickBestNodeForNewGroup({
                masterUrl: getMasterApiUrl(),
                workerPool: loadSavedWorkerPool(),
                gasSavedNodes: loadGasStudioSavedNodes(),
                serverWorkerPool: serverDiscoveredWorkerPool,
                groupNodes: readCachedGroupNodesFromCore(),
                pendingAssignments: loadPendingGroupAssignments(),
                removedUrls: removedWorkerUrlsSession,
                users: readCurrentUsersList(),
                extraGroups: draftExtraGroups,
                targetGroup: targetGrp
            });

            if (targetGrp && picked.alreadyAssigned) {
                hint.textContent = `กลุ่ม "${targetGrp}" ประจำอยู่ที่: ${picked.node.label} (${picked.node.groupCount} กลุ่ม · ${picked.node.userCount} คน)`;
                hint.className = 'text-[11px] text-slate-600 font-medium tabular-nums';
            } else if (targetGrp) {
                hint.textContent = `กลุ่มใหม่ "${targetGrp}" → ระบบจะจัดลง: ${picked.node.label} (ปัจจุบัน ${picked.node.groupCount} กลุ่ม · ${picked.node.userCount} คน)`;
                hint.className = 'text-[11px] text-emerald-700 font-semibold tabular-nums';
            } else {
                hint.textContent = stats.workerPool.length > 0
                    ? `โหนดว่างถัดไปสำหรับกลุ่มใหม่: ${picked.node.label} (${picked.node.groupCount} กลุ่ม · ${picked.node.userCount} คน)`
                    : 'ยังไม่มีโหนดย่อยในคลัง — กดปุ่ม "แบ่งโหนดอัตโนมัติ" ด้านบนเพื่อเพิ่มลิงก์ /exec ของโหนด 2, 3';
                hint.className = stats.workerPool.length > 0
                    ? 'text-[11px] text-indigo-700 font-medium tabular-nums'
                    : 'text-[11px] text-amber-700 font-medium';
            }
        }
    }

    function toggleBalancerPanel() {
        isBalancerPanelExpanded = !isBalancerPanelExpanded;
        renderBalancerPanelUI();
    }

    function openBalancerPanel() {
        isBalancerPanelExpanded = true;
        renderBalancerPanelUI();
    }

    function handleAddWorkerPoolFormSubmit() {
        const lblInp = document.getElementById('peaNbWorkerLabelInput');
        const urlInp = document.getElementById('peaNbWorkerUrlInput');
        const rawLabel = (lblInp?.value || '').trim();
        const rawUrl = (urlInp?.value || '').trim();

        const res = upsertWorkerInPool({ url: rawUrl, label: rawLabel });
        if (!res.ok) {
            setBalancerFeedback('error', res.error);
            if (urlInp && typeof urlInp.focus === 'function') urlInp.focus();
            return;
        }
        if (lblInp) lblInp.value = '';
        if (urlInp) urlInp.value = '';
        const addedItem = res.list.find((it) => areSameExecUrls(it.url, res.url));
        setBalancerFeedback(
            'ok',
            `เพิ่ม "${(addedItem && addedItem.label) || 'Worker Node'}" เข้าคลังโหนดแล้ว — พร้อมรับกลุ่มผู้ใช้ใหม่อัตโนมัติทันที`
        );
        if (typeof window.showToast === 'function') {
            window.showToast(`✅ เพิ่ม ${(addedItem && addedItem.label) || 'โหนดย่อย'} เข้าคลังแบ่งโหนดแล้ว`);
        }
    }

    function handleQuickCreateBalancedGroups() {
        const inp = document.getElementById('peaNbNewGroupsBatchInput');
        const raw = String(inp?.value || '').trim();
        if (!raw) {
            setBalancerFeedback('error', 'กรุณาพิมพ์ชื่อกลุ่ม กฟส. ใหม่ (เช่น กฟส.บ้านค่าย หรือคั่นด้วยเครื่องหมายจุลภาค , เพื่อสร้างหลายกลุ่มพร้อมกัน)');
            if (inp && typeof inp.focus === 'function') inp.focus();
            return;
        }

        const parts = raw.split(/[,;\n]+/).map((s) => fallbackNormalizePeaGroupName(s)).filter(Boolean);
        const uniqueNew = Array.from(new Set(parts));
        if (uniqueNew.length === 0) {
            setBalancerFeedback('error', 'ชื่อกลุ่มไม่ถูกต้อง กรุณาระบุชื่อสาขา เช่น กฟส.บ้านค่าย');
            return;
        }

        const pending = loadPendingGroupAssignments();
        const assignedReport = [];

        uniqueNew.forEach((grp) => {
            if (!draftExtraGroups.includes(grp)) draftExtraGroups.push(grp);
            const picked = pickBestNodeForNewGroup({
                masterUrl: getMasterApiUrl(),
                workerPool: loadSavedWorkerPool(),
                gasSavedNodes: loadGasStudioSavedNodes(),
                serverWorkerPool: serverDiscoveredWorkerPool,
                groupNodes: readCachedGroupNodesFromCore(),
                pendingAssignments: pending,
                removedUrls: removedWorkerUrlsSession,
                users: readCurrentUsersList(),
                extraGroups: draftExtraGroups,
                targetGroup: grp
            });
            const assignedUrl = picked.node.isMaster ? '' : picked.node.url;
            pending[grp] = assignedUrl;
            assignedReport.push(`${grp} → ${picked.node.label}`);
        });

        persistPendingGroupAssignments(pending);
        applyLocalRouteCacheMirror(pending);
        if (inp) inp.value = '';

        // Pre-fill the first newly created group into the Add User form so admin can add accounts immediately!
        const firstGrp = uniqueNew[0];
        if (typeof window.refreshUserGroupSelectOptions === 'function') {
            window.refreshUserGroupSelectOptions();
        }
        const newGrpSel = document.getElementById('newAccountGroupSelect');
        const newGrpCustom = document.getElementById('newAccountCustomGroupInput');
        if (newGrpSel) newGrpSel.value = firstGrp;
        if (newGrpCustom) newGrpCustom.value = firstGrp;

        setBalancerFeedback(
            'ok',
            `จัดสรรกลุ่มใหม่เรียบร้อย (${assignedReport.join(' · ')}) — กด "บันทึกผังโหนดขึ้นชีตหลัก" หรือเพิ่มบัญชีผู้ใช้ในกลุ่มนี้ต่อได้เลย`
        );
        refreshAllNodeBalancerUI();
    }

    function handleRunAutoBalance(mode) {
        const safeMode = mode === 'rebalance_all' ? 'rebalance_all' : 'new_only';
        const plan = planAutoBalanceAssignments({
            mode: safeMode,
            masterUrl: getMasterApiUrl(),
            workerPool: loadSavedWorkerPool(),
            gasSavedNodes: loadGasStudioSavedNodes(),
            serverWorkerPool: serverDiscoveredWorkerPool,
            groupNodes: readCachedGroupNodesFromCore(),
            pendingAssignments: loadPendingGroupAssignments(),
            removedUrls: removedWorkerUrlsSession,
            users: readCurrentUsersList(),
            extraGroups: draftExtraGroups
        });

        if (plan.statsBefore.workerPool.length === 0) {
            setBalancerFeedback('warn', 'กรุณาเพิ่มลิงก์ /exec ของโหนดย่อย (เช่น โหนด 2, โหนด 3) ลงในคลังโหนดด้านบนก่อนสั่งจัดสรรอัตโนมัติ');
            return;
        }

        if (plan.changes.length === 0) {
            setBalancerFeedback(
                'info',
                safeMode === 'new_only'
                    ? 'ทุกกลุ่มที่มีอยู่ในขณะนี้ถูกผูกโหนดไว้ครบถ้วนแล้ว — เมื่อสร้างกลุ่ม กฟส. ใหม่ ระบบจะจัดลงโหนดที่ว่างที่สุดให้อัตโนมัติ'
                    : 'สัดส่วนโหลดของทุกโหนดสมดุลดีที่สุดอยู่แล้ว ไม่ต้องย้ายกลุ่มเพิ่มเติม'
            );
            return;
        }

        const commitPlan = () => {
            const pending = Object.assign({}, loadPendingGroupAssignments(), plan.assignments);
            persistPendingGroupAssignments(pending);
            applyLocalRouteCacheMirror(pending);
            const summaryTxt = plan.changes
                .map((c) => `${c.groupName}: ${c.fromLabel} → ${c.toLabel}`)
                .join(' · ');
            setBalancerFeedback(
                'ok',
                `คำนวณแบ่งโหนดอัตโนมัติ ${plan.changes.length} กลุ่มแล้ว (${summaryTxt}) — กดปุ่ม "บันทึกผังโหนดขึ้นชีตหลัก" เพื่อยืนยันใช้งานจริง`
            );
            refreshAllNodeBalancerUI();
        };

        if (safeMode === 'rebalance_all' && plan.movedExistingDataGroups.length > 0 && typeof window.showCustomConfirm === 'function') {
            window.showCustomConfirm(
                `การเกลี่ยใหม่ทั้งหมดจะย้ายกลุ่มที่มีไฟล์ชีตข้อมูลเดิมอยู่แล้ว (${plan.movedExistingDataGroups.join(', ')}) ไปยังโหนดใหม่ ซึ่งโหนดปลายทางจะสร้างชีตสาขาชุดใหม่แยกจากโหนดเดิม คุณต้องการดำเนินการต่อหรือไม่?`,
                commitPlan,
                'ยืนยันการเกลี่ยโหนดใหม่ทั้งหมด'
            );
            return;
        }

        commitPlan();
    }

    function handleManualGroupNodeSelectChange(groupName, selectedValue) {
        const cleanGrp = fallbackNormalizePeaGroupName(groupName);
        if (!cleanGrp) return;
        const pending = loadPendingGroupAssignments();
        const assignedUrl = (!selectedValue || selectedValue === MASTER_NODE_ID)
            ? ''
            : normalizeGasExecUrl(selectedValue);
        pending[cleanGrp] = assignedUrl;
        persistPendingGroupAssignments(pending);
        applyLocalRouteCacheMirror({ [cleanGrp]: assignedUrl });
        const stats = getLiveClusterStats([cleanGrp]);
        const summary = stats.groupSummaries.find((g) => g.groupName === cleanGrp);
        setBalancerFeedback(
            'info',
            `เปลี่ยนโหนดของ "${cleanGrp}" เป็น "${(summary && summary.assignedLabel) || 'โหนดหลัก'}" แล้ว — กด "บันทึกผังโหนดขึ้นชีตหลัก" เพื่อซิงค์ทันที`
        );
        refreshAllNodeBalancerUI();
    }

    function renderBalancerPanelUI() {
        const host = document.getElementById('peaNodeBalancerHost');
        const toggleBtnBadge = document.getElementById('peaNodeBalancerHeaderCount');
        const stats = getLiveClusterStats();

        if (toggleBtnBadge) {
            toggleBtnBadge.textContent = `${stats.nodes.length} โหนด`;
        }
        if (!host) return;

        const pendingCount = stats.groupSummaries.filter((g) => g.isPendingChange).length;
        const autoOn = isAutoAssignNewGroupsEnabled();

        if (!isBalancerPanelExpanded) {
            const summaryLine = stats.nodes
                .map((n) => `${escHtml(n.label)}: ${n.groupCount} กลุ่ม / ${n.userCount} คน`)
                .join(' · ');
            host.innerHTML = `
                <div class="px-4 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div class="text-slate-600 truncate tabular-nums">
                        <span class="font-semibold text-slate-800">สถานะคลังโหนด (${stats.nodes.length} โหนด):</span>
                        <span>${summaryLine}</span>
                    </div>
                    <button type="button" id="peaNbExpandSummaryBtn" onclick="window.PeaNodeBalancer.togglePanel()" class="text-indigo-700 hover:text-indigo-900 font-bold whitespace-nowrap shrink-0">
                        ตั้งค่าแบ่งโหนดอัตโนมัติ ${pendingCount > 0 ? `(รอซิงค์ ${pendingCount})` : '▾'}
                    </button>
                </div>`;
            return;
        }

        const feedbackPalette = inlineBalancerFeedback ? ({
            ok: 'bg-emerald-50 border-emerald-300 text-emerald-900',
            warn: 'bg-amber-50 border-amber-300 text-amber-900',
            error: 'bg-rose-50 border-rose-300 text-rose-900',
            info: 'bg-indigo-50 border-indigo-200 text-indigo-900'
        }[inlineBalancerFeedback.level] || 'bg-slate-50 border-slate-200 text-slate-800') : '';

        const feedbackHtml = inlineBalancerFeedback
            ? `<div id="peaNbFeedbackBanner" role="status" aria-live="polite" class="rounded-xl border px-3 py-2 text-[11px] font-semibold leading-relaxed ${feedbackPalette} space-y-1.5">
                    <div>${escHtml(inlineBalancerFeedback.text)}</div>
                    ${inlineBalancerFeedback.needsMasterUpgrade
                        ? `<div><button type="button" onclick="if(typeof openAppsScriptStudioModal==='function') openAppsScriptStudioModal()" class="bg-violet-600 hover:bg-violet-700 text-white px-2.5 py-1 rounded-lg text-[11px] font-bold transition whitespace-nowrap">เปิดศูนย์อัปเดตโหนดหลัก (Code.gs v6.9.5)</button></div>`
                        : ''}
               </div>`
            : '';

        const nodesRowsHtml = stats.nodes.map((n) => {
            const barColor = n.userCount > RECOMMENDED_USERS_PER_NODE
                ? 'bg-rose-500'
                : (n.userCount > 55 ? 'bg-amber-500' : 'bg-emerald-600');
            const loadStateText = n.userCount === 0 && !n.isMaster
                ? 'โหนดว่างพร้อมรับกลุ่มใหม่'
                : (n.userCount > RECOMMENDED_USERS_PER_NODE ? 'เกินเกณฑ์แนะนำ 80 คน' : 'โหลดปกติ');
            const shortExec = n.isMaster
                ? 'ชีตหลักบัญชีกลาง'
                : (n.deploymentId ? `...${n.deploymentId.slice(-10)}/exec` : '/exec');

            return `
                <div class="py-2 first:pt-0 last:pb-0 flex flex-col gap-1.5">
                    <div class="flex items-center justify-between gap-2 text-xs">
                        <div class="min-w-0 flex-1">
                            <div class="font-bold text-slate-800 truncate">${escHtml(n.label)}</div>
                            <div class="text-[11px] text-slate-500 truncate tabular-nums">
                                <span>${n.isMaster ? 'Master Node' : 'Worker Node'}</span>
                                <span aria-hidden="true"> · </span>
                                <span class="font-mono">${escHtml(shortExec)}</span>
                                <span aria-hidden="true"> · </span>
                                <span>${loadStateText}</span>
                            </div>
                        </div>
                        <div class="flex items-center gap-2 shrink-0 tabular-nums">
                            <span class="text-xs font-bold text-slate-800 whitespace-nowrap">${n.groupCount} กลุ่ม · ${n.userCount} คน</span>
                            ${!n.isMaster ? `<button type="button" data-worker-url="${escHtml(n.url)}" onclick="window.PeaNodeBalancer.removeWorker(this.dataset.workerUrl)" aria-label="ลบ ${escHtml(n.label)} ออกจากคลังโหนด" class="text-rose-600 hover:bg-rose-50 border border-rose-200 px-2 py-1 rounded-lg text-[11px] font-semibold transition whitespace-nowrap">ลบ</button>` : ''}
                        </div>
                    </div>
                    <div class="w-full bg-slate-200/80 h-1.5 rounded-full overflow-hidden">
                        <div class="${barColor} h-full" style="width:${Math.max(n.groupCount > 0 ? 5 : 0, n.capacityPct)}%"></div>
                    </div>
                </div>`;
        }).join('');

        const groupRoutingRowsHtml = stats.groupSummaries.map((gs) => {
            const selectOptions = [
                `<option value="${MASTER_NODE_ID}" ${gs.isMaster ? 'selected' : ''}>โหนดหลัก (Master)</option>`,
                ...stats.nodes.slice(1).map((n) => {
                    const selected = !gs.isMaster && areSameExecUrls(gs.assignedUrl, n.url);
                    return `<option value="${escHtml(n.url)}" ${selected ? 'selected' : ''}>${escHtml(n.label)}</option>`;
                })
            ].join('');

            return `
                <div class="py-1.5 flex items-center justify-between gap-2 text-xs">
                    <div class="min-w-0 flex-1 tabular-nums">
                        <span class="font-bold text-slate-800">${escHtml(gs.groupName)}</span>
                        <span class="text-slate-400" aria-hidden="true"> · </span>
                        <span class="text-[11px] text-slate-600">${gs.userCount} คน</span>
                        ${gs.isPendingChange ? '<span class="text-amber-700 text-[11px] font-semibold"> · รอบันทึก</span>' : ''}
                    </div>
                    <select aria-label="เลือกโหนดสำหรับ ${escHtml(gs.groupName)}" data-group-name="${escHtml(gs.groupName)}" onchange="window.PeaNodeBalancer.setGroupNode(this.dataset.groupName, this.value)" class="w-44 max-w-[52%] px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 bg-white focus:outline-none">
                        ${selectOptions}
                    </select>
                </div>`;
        }).join('');

        host.innerHTML = `
            <div class="p-4 bg-slate-50 border-b border-slate-200 space-y-3 text-xs">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <h4 class="font-bold text-slate-900 text-xs sm:text-sm">ระบบจัดการคลังโหนดและแบ่งกลุ่มผู้ใช้อัตโนมัติ</h4>
                        <p class="text-[11px] text-slate-600">กระจายกลุ่ม กฟส. ใหม่ไปยังโหนดย่อยที่มีผู้ใช้งานน้อยที่สุดอัตโนมัติ (แนะนำไม่เกิน ${RECOMMENDED_USERS_PER_NODE} คน/โหนด)</p>
                    </div>
                    <button type="button" onclick="window.PeaNodeBalancer.togglePanel()" class="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-semibold whitespace-nowrap shrink-0">ย่อหน้าต่าง ▴</button>
                </div>

                ${feedbackHtml}

                <label class="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2 cursor-pointer select-none">
                    <span class="text-xs font-semibold text-slate-800">จัดสรรโหนดว่างอัตโนมัติทันทีเมื่อสร้างกลุ่มผู้ใช้ กฟส. ใหม่</span>
                    <input type="checkbox" id="peaNbAutoAssignToggle" ${autoOn ? 'checked' : ''} onchange="window.PeaNodeBalancer.setAutoAssign(this.checked)" class="h-4 w-4 rounded border-slate-300 text-indigo-600">
                </label>

                <div class="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5">
                    <div class="flex items-center justify-between gap-2">
                        <span class="font-bold text-slate-800">01. คลังโหนดในระบบ (${stats.nodes.length} โหนด)</span>
                        <span class="text-[11px] text-slate-500 tabular-nums">รวม ${stats.groupSummaries.length} กลุ่ม</span>
                    </div>
                    <div class="divide-y divide-slate-100">${nodesRowsHtml}</div>
                    <div class="pt-2 border-t border-slate-100 space-y-1.5">
                        <label for="peaNbWorkerUrlInput" class="block text-[11px] font-semibold text-slate-700">เพิ่มโหนดย่อยเข้าคลัง (วางลิงก์ Web App /exec ของโหนด 2, 3, ...)</label>
                        <div class="grid grid-cols-1 sm:grid-cols-12 gap-1.5">
                            <input type="text" id="peaNbWorkerLabelInput" placeholder="ชื่อโหนด เช่น PEA_Worker_Node_3" class="sm:col-span-4 px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white focus:outline-none">
                            <input type="text" id="peaNbWorkerUrlInput" placeholder="https://script.google.com/macros/s/.../exec" class="sm:col-span-5 px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-mono bg-white focus:outline-none">
                            <button type="button" id="peaNbAddWorkerBtn" onclick="window.PeaNodeBalancer.submitAddWorker()" class="sm:col-span-3 bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap">เพิ่มโหนด</button>
                        </div>
                    </div>
                </div>

                <div class="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
                    <label for="peaNbNewGroupsBatchInput" class="block font-bold text-slate-800">02. สร้างกลุ่ม กฟส. ใหม่พร้อมจัดลงโหนดว่างอัตโนมัติ</label>
                    <p class="text-[11px] text-slate-500">สร้างกลุ่มรอไว้ก่อนเพิ่มรายชื่อพนักงานได้ทันที (คั่นด้วย , หากต้องการสร้างหลายสาขาพร้อมกัน)</p>
                    <div class="flex gap-1.5">
                        <input type="text" id="peaNbNewGroupsBatchInput" placeholder="เช่น กฟส.บ้านค่าย, กฟส.ปลวกแดง" class="flex-1 min-w-0 px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white focus:outline-none">
                        <button type="button" id="peaNbQuickCreateGroupBtn" onclick="window.PeaNodeBalancer.quickCreateGroups()" class="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0">สร้างกลุ่ม &amp; จัดโหนด</button>
                    </div>
                </div>

                <div class="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <span class="font-bold text-slate-800">03. ผังจับคู่กลุ่ม กฟส. กับโหนด (${stats.groupSummaries.length} กลุ่ม)</span>
                        <div class="flex flex-wrap items-center gap-1.5">
                            <button type="button" id="peaNbAutoAssignNewBtn" onclick="window.PeaNodeBalancer.runAutoBalance('new_only')" class="bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 px-2.5 py-1 rounded-lg text-[11px] font-bold transition whitespace-nowrap">จัดสรรกลุ่มใหม่ลงโหนดว่าง</button>
                            <button type="button" id="peaNbRebalanceAllBtn" onclick="window.PeaNodeBalancer.runAutoBalance('rebalance_all')" class="bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition whitespace-nowrap">เกลี่ยทุกกลุ่มให้สมดุล</button>
                        </div>
                    </div>
                    <div class="divide-y divide-slate-100 max-h-44 overflow-y-auto pr-1">${groupRoutingRowsHtml}</div>
                    <div class="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                        <span class="text-[11px] text-slate-500">${pendingCount > 0 ? `มีการเปลี่ยนแปลงรอซิงค์ ${pendingCount} กลุ่ม` : 'ข้อมูลผังโหนดตรงกับสถานะล่าสุด'}</span>
                        <button type="button" id="peaNbSaveRoutesToMasterBtn" ${isSavingRoutesToMaster ? 'disabled' : ''} onclick="window.PeaNodeBalancer.syncToMaster()" class="bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white px-3.5 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap">
                            ${isSavingRoutesToMaster ? 'กำลังบันทึกขึ้นชีตหลัก...' : 'บันทึกผังโหนดขึ้นชีตหลัก'}
                        </button>
                    </div>
                </div>

                ${buildHealthAndQuotaSectionHtml(stats)}
            </div>`;
    }

    function collectLocalBranchQuotaMetrics(statsOpt) {
        const st = statsOpt || getLiveClusterStats();
        const readJsonSafe = (k, fb) => {
            try {
                const raw = (root.PeaCore && typeof root.PeaCore.rawStorageGet === 'function')
                    ? root.PeaCore.rawStorageGet(k)
                    : localStorage.getItem(k);
                return raw ? JSON.parse(raw) : fb;
            } catch (e) {
                return fb;
            }
        };
        return computeBranchQuotaMetrics({
            knownBranches: (st.groupSummaries || []).map((g) => g.groupName),
            outages: readJsonSafe('elecReportsComplete_all', []),
            faults: readJsonSafe('fault_reports_all', []),
            txRecords: readJsonSafe('elec_tx_load_records_v1', []),
            deletedRegistry: readJsonSafe('elec_deleted_jobs_registry', {}),
            closedRegistry: readJsonSafe('elec_closed_jobs_registry', {})
        });
    }

    function buildHealthAndQuotaSectionHtml(stats) {
        const quotaRows = collectLocalBranchQuotaMetrics(stats);
        const nodeHealthRowsHtml = (stats.nodes || []).map((n) => {
            const key = n.isMaster ? MASTER_NODE_ID : n.url;
            const ping = nodeHealthPingCache[key];
            let badgeHtml = `<span class="text-[10px] font-semibold text-slate-500 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md">ยังไม่ได้สแกน</span>`;
            if (ping) {
                if (ping.ok) {
                    const latTone = ping.latencyMs > 2500 ? 'bg-amber-50 border-amber-300 text-amber-900' : 'bg-emerald-50 border-emerald-300 text-emerald-900';
                    const pushTxt = ping.pushReady ? 'Push พร้อม' : 'ยังไม่ตั้ง VAPID';
                    badgeHtml = `<span class="text-[10px] font-bold ${latTone} border px-2 py-0.5 rounded-md tabular-nums">ออนไลน์ ${ping.latencyMs} ms · ${pushTxt}</span>`;
                } else {
                    badgeHtml = `<span class="text-[10px] font-bold bg-rose-50 border border-rose-300 text-rose-900 px-2 py-0.5 rounded-md">${escHtml(ping.error || 'เชื่อมต่อไม่สำเร็จ')}</span>`;
                }
            }
            return `<div class="py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div class="font-semibold text-slate-800 truncate">${escHtml(n.label)} <span class="text-slate-400 font-normal">(${n.groupCount} สาขา / ${n.userCount} คน)</span></div>
                <div>${badgeHtml}</div>
            </div>`;
        }).join('');

        const quotaRowsHtml = quotaRows.map((q) => {
            const barJob = q.jobPct >= 95 ? 'bg-rose-600' : (q.jobPct >= 80 ? 'bg-amber-500' : 'bg-emerald-600');
            const barTx = q.txPct >= 95 ? 'bg-rose-600' : (q.txPct >= 80 ? 'bg-amber-500' : 'bg-sky-600');
            const warnBadge = q.level === 'critical'
                ? `<span class="text-[10px] font-extrabold bg-rose-100 text-rose-800 border border-rose-300 px-1.5 py-0.5 rounded">ใกล้เต็มเพดาน ควรตัดยอด</span>`
                : (q.level === 'warn' ? `<span class="text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300 px-1.5 py-0.5 rounded">เฝ้าระวัง ≥80%</span>` : '');
            return `<div class="py-2 space-y-1">
                <div class="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                    <span class="font-bold text-slate-800">${escHtml(q.groupName)}</span>
                    <div class="flex items-center gap-1.5 tabular-nums text-[10px] text-slate-600">
                        ${warnBadge}
                        <span>ใบงาน <b>${q.totalJobs}</b>/${q.jobCap} (ค้าง ${q.activeJobs} · เสร็จ ${q.doneJobs})</span>
                        <span>·</span>
                        <span>วัดโหลด <b>${q.txCount}</b>/${q.txCap}</span>
                    </div>
                </div>
                <div class="grid grid-cols-2 gap-2">
                    <div class="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden" title="โควตาใบงาน ${q.jobPct}%"><div class="${barJob} h-full rounded-full" style="width:${Math.max(3, q.jobPct)}%"></div></div>
                    <div class="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden" title="โควตาวัดโหลดหม้อแปลง ${q.txPct}%"><div class="${barTx} h-full rounded-full" style="width:${Math.max(3, q.txPct)}%"></div></div>
                </div>
            </div>`;
        }).join('');

        return `<div id="peaNbHealthDashboardBox" class="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <span class="font-bold text-slate-800">04. ตรวจสุขภาพโหนด &amp; โควตารายสาขา (Multi-Node Health &amp; Quota)</span>
                    ${lastHealthScanTimeLabel ? `<span class="ml-1.5 text-[10px] text-slate-400">สแกนล่าสุด ${escHtml(lastHealthScanTimeLabel)}</span>` : ''}
                </div>
                <button type="button" id="peaNbRunHealthScanBtn" ${isScanningClusterHealth ? 'disabled' : ''} onclick="window.PeaNodeBalancer.runClusterHealthCheck()" class="bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white px-2.5 py-1 rounded-lg text-[11px] font-bold transition whitespace-nowrap">
                    ${isScanningClusterHealth ? 'กำลังสแกนทุกโหนด...' : '🏥 สแกนสุขภาพโหนด & โควตาสาขา'}
                </button>
            </div>
            <div class="divide-y divide-slate-100 border border-slate-100 rounded-lg px-2.5 bg-slate-50/70">${nodeHealthRowsHtml}</div>
            <div class="space-y-1">
                <div class="flex items-center justify-between text-[10px] font-semibold text-slate-500">
                    <span>ปริมาณข้อมูลรายสาขาเทียบเพดานชีต (ซ้าย: ใบงาน / ${MAX_BRANCH_JOBS_QUOTA_CAP} · ขวา: วัดโหลดหม้อแปลง / ${MAX_BRANCH_TX_QUOTA_CAP})</span>
                    <span>${quotaRows.length} สาขา</span>
                </div>
                <div class="divide-y divide-slate-100 max-h-44 overflow-y-auto pr-1">${quotaRowsHtml || '<div class="text-center text-slate-400 text-[11px] py-3">ยังไม่มีข้อมูลใบงานในเครื่องนี้</div>'}</div>
            </div>
        </div>`;
    }

    async function runClusterHealthCheck() {
        if (isScanningClusterHealth) return;
        isScanningClusterHealth = true;
        renderBalancerPanelUI();
        try {
            const stats = getLiveClusterStats();
            await Promise.all((stats.nodes || []).map(async (n) => {
                const key = n.isMaster ? MASTER_NODE_ID : n.url;
                const targetUrl = normalizeGasExecUrl(n.url || getMasterApiUrl());
                if (!targetUrl) {
                    nodeHealthPingCache[key] = { ok: false, latencyMs: 0, pushReady: false, error: 'ยังไม่ได้ตั้งลิงก์ /exec' };
                    return;
                }
                const t0 = Date.now();
                const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
                const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, 12000) : null;
                try {
                    const sep = targetUrl.includes('?') ? '&' : '?';
                    const res = await fetch(`${targetUrl}${sep}action=verifyPushReady&t=${Date.now()}`, {
                        method: 'GET',
                        cache: 'no-store',
                        ...(ctrl ? { signal: ctrl.signal } : {})
                    });
                    const latencyMs = Math.max(1, Date.now() - t0);
                    if (!res.ok) {
                        nodeHealthPingCache[key] = { ok: false, latencyMs, pushReady: false, error: `HTTP ${res.status}` };
                        return;
                    }
                    const json = await res.json();
                    const isVerified = Boolean(json && (json.status === 'success' || json.ok || json.vapidPublicKey !== undefined));
                    const isLegacyAuthGated = Boolean(!isVerified && json && json.unauthorized === true);
                    const ok = isVerified || isLegacyAuthGated;
                    const pushReady = Boolean(isVerified && (json.pushReady || (json.vapidPublicKey && String(json.vapidPublicKey).length > 20)));
                    nodeHealthPingCache[key] = {
                        ok,
                        latencyMs,
                        pushReady,
                        error: isVerified ? '' : (isLegacyAuthGated ? 'รออัปเดต Code.gs v279' : 'สคริปต์รุ่นเก่า')
                    };
                } catch (err) {
                    nodeHealthPingCache[key] = { ok: false, latencyMs: Date.now() - t0, pushReady: false, error: 'หมดเวลา/ออฟไลน์' };
                } finally {
                    if (timer) clearTimeout(timer);
                }
            }));
            lastHealthScanTimeLabel = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        } finally {
            isScanningClusterHealth = false;
            renderBalancerPanelUI();
        }
    }

    function refreshAllNodeBalancerUI() {
        renderBalancerPanelUI();
        if (document.getElementById('userAccountListContainer') && typeof window.renderUserAccountList === 'function') {
            try { window.renderUserAccountList(); } catch (e) {}
        }
        renderNewAccountNodeSelectorAndPreview();
        if (typeof window.injectAdminBranchScopeBar === 'function') {
            try { window.injectAdminBranchScopeBar(); } catch (e) {}
        }
    }

    function getDraftExtraGroups() {
        return draftExtraGroups.slice();
    }

    Object.assign(exportedApi, {
        ingestServerNodeMetadata,
        getLiveClusterStats,
        getNodeLabelForGroup,
        getDraftExtraGroups,
        upsertWorkerInPool,
        removeWorker: removeWorkerFromPool,
        resolveAssignmentForAccountSave,
        transferGroupRoute,
        buildSaveUsersRoutingPayload,
        syncToMaster: syncGroupNodeRoutesToMaster,
        togglePanel: toggleBalancerPanel,
        openPanel: openBalancerPanel,
        setAutoAssign: setAutoAssignNewGroupsEnabled,
        isAutoAssignEnabled: isAutoAssignNewGroupsEnabled,
        submitAddWorker: handleAddWorkerPoolFormSubmit,
        quickCreateGroups: handleQuickCreateBalancedGroups,
        runAutoBalance: handleRunAutoBalance,
        setGroupNode: handleManualGroupNodeSelectChange,
        runClusterHealthCheck,
        collectLocalBranchQuotaMetrics,
        refreshUI: refreshAllNodeBalancerUI,
        refreshPreview: renderNewAccountNodeSelectorAndPreview
    });
})(typeof globalThis !== 'undefined' ? globalThis : this);
