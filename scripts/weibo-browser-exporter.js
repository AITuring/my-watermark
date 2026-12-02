/**
 * 微博个人主页全量采集脚本（浏览器 Console 版）
 *
 * 使用方式：
 * 1. 在已登录微博的浏览器中打开 https://weibo.com/u/7734200964
 * 2. 打开开发者工具（macOS: Option + Command + I），切换到 Console 面板
 * 3. 复制本文件全部内容粘贴到控制台并回车（如 Chrome 提示粘贴保护，先输入 allow pasting 回车）
 * 4. 右下角会显示实时进度条，完成后自动下载 weibo-7734200964-raw.json
 * 5. 将下载的 JSON 放到项目的 .tmp/weibo-7734200964-raw.json（或告知路径即可）
 */
(async function runWeiboExporter() {
    const DEFAULT_UID = '7734200964';
    const uidFromPath = location.pathname.match(/\/u\/(\d+)/)?.[1] || location.pathname.match(/^\/(\d{6,})/)?.[1];
    const UID = uidFromPath || window.$CONFIG?.user?.idstr || DEFAULT_UID;

    if (window.__WEIBO_EXPORTER_RUNNING__) {
        console.warn('[WeiboExporter] 已在运行中，如需停止请点击右下角浮窗的「停止并导出」。');
        return;
    }
    window.__WEIBO_EXPORTER_RUNNING__ = true;

    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const jitter = (base, spread = 200) => base + Math.floor(Math.random() * spread);

    function getXsrfToken() {
        const match = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/);
        return match ? decodeURIComponent(match[1]) : '';
    }

    async function fetchJson(url, maxRetries = 4) {
        let lastErr = null;
        for (let attempt = 0; attempt <= maxRetries; attempt++) {
            try {
                const xsrf = getXsrfToken();
                const res = await fetch(url, {
                    method: 'GET',
                    credentials: 'include',
                    headers: {
                        'Accept': 'application/json, text/plain, */*',
                        'X-Requested-With': 'XMLHttpRequest',
                        ...(xsrf ? { 'X-XSRF-TOKEN': xsrf } : {}),
                    },
                });
                if (res.status === 429 || res.status === 418 || res.status >= 500) {
                    const waitMs = Math.min(25000, 3000 * Math.pow(2, attempt));
                    updateHud(`触发限流 (${res.status})，${Math.round(waitMs / 1000)}s 后重试...`);
                    await sleep(waitMs);
                    continue;
                }
                if (!res.ok) {
                    throw new Error(`HTTP ${res.status}`);
                }
                const json = await res.json();
                if (json && json.ok === 1) {
                    return json;
                }
                if (attempt < maxRetries) {
                    await sleep(2500 * (attempt + 1));
                    continue;
                }
                return json;
            } catch (err) {
                lastErr = err;
                if (attempt < maxRetries) {
                    await sleep(2500 * (attempt + 1));
                }
            }
        }
        throw lastErr || new Error(`Request failed: ${url}`);
    }

    function extractImageEntry(pid, info) {
        if (!info || typeof info !== 'object') return null;
        const best = info.largest || info.original || info.mw2000 || info.large || info.bmiddle || {};
        return {
            pid: pid || info.pic_id || '',
            type: info.type || 'pic',
            width: Number(best.width || info.original?.width || info.large?.width || 0) || null,
            height: Number(best.height || info.original?.height || info.large?.height || 0) || null,
            largest_url: info.largest?.url || null,
            original_url: info.original?.url || null,
            mw2000_url: info.mw2000?.url || null,
            large_url: info.large?.url || null,
            bmiddle_url: info.bmiddle?.url || null,
            video_url: info.video || null,
        };
    }

    function extractImages(post) {
        const result = [];
        const seen = new Set();

        const picIds = Array.isArray(post.pic_ids) ? post.pic_ids : [];
        const picInfos = post.pic_infos && typeof post.pic_infos === 'object' ? post.pic_infos : {};
        for (const pid of picIds) {
            const entry = extractImageEntry(pid, picInfos[pid]);
            if (entry && !seen.has(entry.pid)) {
                seen.add(entry.pid);
                result.push(entry);
            }
        }

        const mixItems = post.mix_media_info?.items;
        if (Array.isArray(mixItems)) {
            for (const item of mixItems) {
                if (item?.type === 'pic' && item.data) {
                    const pid = item.id || item.data.pic_id || '';
                    const entry = extractImageEntry(pid, item.data);
                    if (entry && (!entry.pid || !seen.has(entry.pid))) {
                        if (entry.pid) seen.add(entry.pid);
                        result.push(entry);
                    }
                }
            }
        }

        return result;
    }

    function normalizePost(post, uid) {
        const retweet = post.retweeted_status || null;
        const pageInfo = post.page_info
            ? {
                object_type: post.page_info.object_type || null,
                page_title: post.page_info.page_title || null,
                content1: post.page_info.content1 || null,
                content2: post.page_info.content2 || null,
                page_url: post.page_info.page_url || null,
            }
            : null;

        return {
            idstr: String(post.idstr || post.id || ''),
            mblogid: post.mblogid || '',
            url: post.mblogid ? `https://weibo.com/${uid}/${post.mblogid}` : null,
            created_at: post.created_at || null,
            source: post.source || null,
            region_name: post.region_name || null,
            is_top: Boolean(post.isTop),
            visible: post.visible || null,
            is_retweet: Boolean(retweet),
            retweeted_is_self: Boolean(retweet && String(retweet.user?.idstr || retweet.user?.id || '') === String(uid)),
            retweeted_mblogid: retweet?.mblogid || null,
            retweeted_text_raw: retweet?.text_raw || null,
            isLongText: Boolean(post.isLongText),
            text_raw: post.text_raw || '',
            long_text_raw: null,
            attitudes_count: Number(post.attitudes_count || 0),
            comments_count: Number(post.comments_count || 0),
            reposts_count: Number(post.reposts_count || 0),
            pic_num: Number(post.pic_num || 0),
            images: extractImages(post),
            topic_struct: Array.isArray(post.topic_struct)
                ? post.topic_struct.map((t) => ({
                    topic_title: t.topic_title || '',
                    topic_url: t.topic_url || '',
                }))
                : [],
            tag_struct: Array.isArray(post.tag_struct)
                ? post.tag_struct.map((t) => ({
                    tag_name: t.tag_name || '',
                    tag_type: t.tag_type ?? null,
                    oid: t.oid || '',
                }))
                : [],
            url_struct: Array.isArray(post.url_struct)
                ? post.url_struct.map((u) => ({
                    url_title: u.url_title || '',
                    short_url: u.short_url || '',
                    long_url: u.long_url || u.ori_url || '',
                    url_type_pic: u.url_type_pic || '',
                }))
                : [],
            page_info: pageInfo,
        };
    }

    // Floating progress HUD
    const oldHud = document.getElementById('weibo-exporter-hud');
    if (oldHud) oldHud.remove();

    const hud = document.createElement('div');
    hud.id = 'weibo-exporter-hud';
    hud.style.cssText = [
        'position:fixed',
        'right:20px',
        'bottom:20px',
        'z-index:999999',
        'width:340px',
        'padding:14px 16px',
        'border-radius:12px',
        'background:#1c1917',
        'color:#fafaf9',
        'font-family:-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif',
        'font-size:13px',
        'line-height:1.5',
        'box-shadow:0 12px 32px rgba(0,0,0,0.32)',
        'border:1px solid rgba(255,255,255,0.12)',
    ].join(';');

    const titleEl = document.createElement('div');
    titleEl.style.cssText = 'font-weight:600;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;';
    titleEl.textContent = `微博文物采集器 · UID ${UID}`;

    const statusEl = document.createElement('div');
    statusEl.style.cssText = 'color:#d6d3d1;font-size:12px;margin-bottom:10px;white-space:pre-line;';
    statusEl.textContent = '准备中...';

    const btnRow = document.createElement('div');
    btnRow.style.cssText = 'display:flex;gap:8px;';

    const stopBtn = document.createElement('button');
    stopBtn.textContent = '停止并立即导出';
    stopBtn.style.cssText = 'flex:1;padding:6px 10px;border-radius:8px;border:none;background:#b45309;color:#fff;font-size:12px;cursor:pointer;font-weight:500;';

    const exportBtn = document.createElement('button');
    exportBtn.textContent = '下载当前快照';
    exportBtn.style.cssText = 'padding:6px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.2);background:transparent;color:#fafaf9;font-size:12px;cursor:pointer;';

    btnRow.appendChild(stopBtn);
    btnRow.appendChild(exportBtn);
    hud.appendChild(titleEl);
    hud.appendChild(statusEl);
    hud.appendChild(btnRow);
    document.body.appendChild(hud);

    let shouldStop = false;
    function updateHud(text) {
        statusEl.textContent = text;
        console.log('[WeiboExporter]', text.replace(/\n/g, ' | '));
    }

    const state = {
        uid: UID,
        fetched_at: new Date().toISOString(),
        profile: null,
        postsMap: new Map(),
        pagesFetched: 0,
        longTextExpanded: 0,
        longTextFailed: 0,
        errors: [],
        stopReason: '',
    };
    window.__WEIBO_EXPORTER_STATE__ = state;

    function buildPayload() {
        const posts = Array.from(state.postsMap.values());
        return {
            version: 1,
            fetched_at: new Date().toISOString(),
            uid: state.uid,
            profile: state.profile,
            stats: {
                pages_fetched: state.pagesFetched,
                total_collected: posts.length,
                original_count: posts.filter((p) => !p.is_retweet).length,
                original_with_images_count: posts.filter((p) => !p.is_retweet && p.images.length > 0).length,
                long_text_expanded: state.longTextExpanded,
                long_text_failed: state.longTextFailed,
                stop_reason: state.stopReason,
                errors: state.errors,
            },
            posts,
        };
    }

    function downloadJson(suffix = 'raw') {
        const payload = buildPayload();
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `weibo-${UID}-${suffix}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        return payload;
    }

    stopBtn.addEventListener('click', () => {
        shouldStop = true;
        stopBtn.disabled = true;
        stopBtn.textContent = '正在收尾导出...';
    });

    exportBtn.addEventListener('click', () => {
        downloadJson('snapshot');
    });

    try {
        // 1. Fetch profile info
        updateHud('正在获取账号资料...');
        try {
            const profileRes = await fetchJson(`/ajax/profile/info?uid=${UID}`);
            const u = profileRes?.data?.user || {};
            state.profile = {
                uid: String(u.idstr || UID),
                screen_name: u.screen_name || '',
                description: u.description || '',
                verified_reason: u.verified_reason || '',
                location: u.location || '',
                statuses_count: Number(u.statuses_count || 0),
                followers_count: Number(u.followers_count || 0),
                friends_count: Number(u.friends_count || 0),
                avatar_hd: u.avatar_hd || u.profile_image_url || '',
                cover_image_phone: u.cover_image_phone || '',
            };
        } catch (err) {
            state.errors.push(`profile: ${err.message}`);
        }

        const expectedTotal = state.profile?.statuses_count || 0;

        // 2. Paginate all posts (feature=0 includes original + retweets so nothing is missed)
        let page = 1;
        let sinceId = '';
        let consecutiveEmpty = 0;
        const MAX_PAGES = 250;

        while (!shouldStop && page <= MAX_PAGES) {
            const params = new URLSearchParams({
                uid: UID,
                page: String(page),
                feature: '0',
            });
            if (sinceId) {
                params.set('since_id', sinceId);
            }

            let res;
            try {
                res = await fetchJson(`/ajax/statuses/mymblog?${params.toString()}`);
            } catch (err) {
                state.errors.push(`page ${page}: ${err.message}`);
                state.stopReason = `page_${page}_error`;
                break;
            }

            const data = res?.data || {};
            const list = Array.isArray(data.list) ? data.list : [];
            let added = 0;
            for (const raw of list) {
                const normalized = normalizePost(raw, UID);
                if (normalized.idstr && !state.postsMap.has(normalized.idstr)) {
                    state.postsMap.set(normalized.idstr, normalized);
                    added += 1;
                }
            }

            state.pagesFetched = page;
            const nextSinceId = data.since_id ? String(data.since_id) : '';
            const totalText = expectedTotal ? `${state.postsMap.size} / ~${expectedTotal}` : `${state.postsMap.size}`;
            updateHud(
                `阶段 1/2：抓取微博列表\n第 ${page} 页 · 已采集 ${totalText} 条（本页新增 ${added}）`
            );

            if (list.length === 0) {
                state.stopReason = 'empty_list';
                break;
            }
            if (!nextSinceId || nextSinceId === sinceId) {
                state.stopReason = 'no_next_since_id';
                break;
            }
            if (added === 0) {
                consecutiveEmpty += 1;
                if (consecutiveEmpty >= 2) {
                    state.stopReason = 'no_new_posts';
                    break;
                }
            } else {
                consecutiveEmpty = 0;
            }

            sinceId = nextSinceId;
            page += 1;
            await sleep(jitter(420, 220));
        }

        if (shouldStop) {
            state.stopReason = 'user_stopped_during_list';
        }

        // 3. Expand long texts for original posts (and self-retweets with long text)
        const longTextTargets = Array.from(state.postsMap.values()).filter(
            (p) => p.isLongText && p.mblogid && (!p.is_retweet || p.retweeted_is_self)
        );

        for (let i = 0; i < longTextTargets.length; i++) {
            if (shouldStop) {
                state.stopReason = 'user_stopped_during_longtext';
                break;
            }
            const post = longTextTargets[i];
            updateHud(
                `阶段 2/2：展开长文完整描述\n进度 ${i + 1} / ${longTextTargets.length}（已采集微博 ${state.postsMap.size} 条）`
            );
            try {
                const ltRes = await fetchJson(`/ajax/statuses/longtext?id=${encodeURIComponent(post.mblogid)}`);
                const content = ltRes?.data?.longTextContent;
                if (typeof content === 'string' && content.length > 0) {
                    post.long_text_raw = content;
                    state.longTextExpanded += 1;
                }
            } catch (err) {
                state.longTextFailed += 1;
                state.errors.push(`longtext ${post.mblogid}: ${err.message}`);
            }
            await sleep(jitter(260, 160));
        }

        if (!state.stopReason) {
            state.stopReason = 'completed';
        }

        const payload = downloadJson('raw');
        updateHud(
            `✅ 采集完成并已自动下载！\n共 ${payload.stats.total_collected} 条微博（原创带图 ${payload.stats.original_with_images_count} 条，展开长文 ${payload.stats.long_text_expanded} 条）\n文件名：weibo-${UID}-raw.json`
        );
        stopBtn.textContent = '已完成';
        stopBtn.disabled = true;
    } finally {
        window.__WEIBO_EXPORTER_RUNNING__ = false;
    }
})();
