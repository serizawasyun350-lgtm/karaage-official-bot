const express = require('express');
const app = express();
const PORT = process.env.PORT || 3000;

// ログ保存用配列
const logs = [];

function addLog(message, type = 'INFO') {
    const time = new Date().toLocaleTimeString('ja-JP', { timeZone: 'Asia/Tokyo' });
    const logEntry = `[${time}] [${type}] ${message}`;
    console.log(logEntry);
    logs.push(logEntry);
    if (logs.length > 150) logs.shift();
}

app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// ==========================================
// /ping ページ（疎通確認用エンドポイント）
// ==========================================
app.get('/ping', (req, res) => {
    const client = global.discordClient;
    const isReady = client && client.isReady();
    const pingData = {
        status: isReady ? "OK" : "STANDBY",
        botTag: isReady ? client.user.tag : null,
        pingMs: isReady ? client.ws.ping : null,
        uptime: process.uptime(),
        timestamp: new Date().toISOString()
    };
    
    // ブラウザでアクセスされた場合は見やすい画面を返す
    if (req.headers.accept && req.headers.accept.includes('text/html')) {
        return res.send(`
        <!DOCTYPE html>
        <html lang="ja">
        <head>
            <meta charset="UTF-8">
            <title>Ping Status - karaage-official-bot</title>
            <style>
                body { background-color: #1e1f22; color: #dbdee1; font-family: monospace; padding: 40px; }
                .box { background: #2b2d31; padding: 20px; border-radius: 8px; border-left: 5px solid ${isReady ? '#23a559' : '#f0b232'}; }
                h1 { margin-top: 0; color: #fff; font-size: 18px; }
            </style>
        </head>
        <body>
            <div class="box">
                <h1>🏓 Ping Status: ${isReady ? 'ONLINE (OK)' : 'OFFLINE'}</h1>
                <p>Bot Tag: <b>${isReady ? client.user.tag : '未接続'}</b></p>
                <p>WebSocket Ping: <b>${isReady ? client.ws.ping + 'ms' : 'N/A'}</b></p>
                <p>Server Uptime: <b>${Math.floor(process.uptime())} 秒</b></p>
                <p><a href="/" style="color: #5865f2;">← ダッシュボードへ戻る</a></p>
            </div>
        </body>
        </html>
        `);
    }
    
    // APIとしてJSONで取得したい場合
    res.json(pingData);
});

// ダッシュボード画面
app.get('/', (req, res) => {
    const client = global.discordClient;
    const isReady = client && client.isReady();
    const guilds = isReady ? Array.from(client.guilds.cache.values()) : [];
    const guildOptions = guilds.map(g => `<option value="${g.id}">${g.name}</option>`).join('');

    res.send(`
    <!DOCTYPE html>
    <html lang="ja">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>karaage-official-bot ダッシュボード</title>
        <style>
            body { background-color: #1e1f22; color: #dbdee1; font-family: 'Segoe UI', Meiryo, sans-serif; margin: 0; padding: 20px; }
            .container { max-width: 900px; margin: 0 auto; }
            .header { background-color: #2b2d31; padding: 20px; border-radius: 8px; margin-bottom: 20px; border-left: 5px solid #5865f2; display: flex; justify-content: space-between; align-items: center; }
            .header h1 { margin: 0; font-size: 20px; color: #fff; }
            .badge { display: inline-block; padding: 4px 10px; background-color: ${isReady ? '#23a559' : '#f0b232'}; color: #fff; border-radius: 12px; font-size: 12px; font-weight: bold; }
            .card { background-color: #2b2d31; padding: 20px; border-radius: 8px; margin-bottom: 20px; }
            .card h2 { margin-top: 0; font-size: 16px; color: #fff; border-bottom: 1px solid #3f4147; padding-bottom: 10px; }
            .form-group { margin-bottom: 12px; }
            label { display: block; font-size: 13px; margin-bottom: 5px; color: #b5bac1; font-weight: bold; }
            select, input { width: 100%; padding: 10px; background-color: #1e1f22; border: 1px solid #3f4147; color: #fff; border-radius: 4px; box-sizing: border-box; }
            .btn { background-color: #5865f2; color: white; border: none; padding: 10px 18px; border-radius: 4px; cursor: pointer; font-weight: bold; font-size: 14px; text-decoration: none; display: inline-block; }
            .btn:hover { background-color: #4752c4; }
            .console-box { background-color: #111214; border: 1px solid #313338; border-radius: 6px; padding: 15px; height: 300px; overflow-y: auto; font-family: Consolas, monospace; font-size: 13px; line-height: 1.5; }
            .log-line { margin: 2px 0; border-bottom: 1px solid #1e1f22; padding-bottom: 2px; }
            .log-error { color: #f23f43; }
            .log-success { color: #23a559; }
            #status-msg { margin-top: 10px; font-weight: bold; }
        </style>
    </head>
    <body>
        <div class="container">
            <div class="header">
                <div>
                    <h1>🛠️ karaage-official-bot ダッシュボード</h1>
                    <div class="badge" style="margin-top: 8px;">● ${isReady ? 'オンライン稼働中 (' + client.user.tag + ')' : '接続待機中...'}</div>
                </div>
                <div>
                    <a href="/ping" target="_blank" class="btn" style="background-color: #2b2d31; border: 1px solid #5865f2;">🏓 /ping ページ確認</a>
                </div>
            </div>

            <div class="card">
                <h2>⚡ ブラウザからチャンネル一括作成</h2>
                <div class="form-group">
                    <label>対象サーバー</label>
                    <select id="guildId" onchange="loadRoles()">${guildOptions || '<option value="">Bot起動待ち...</option>'}</select>
                </div>
                <div class="form-group">
                    <label>チャンネルの種類</label>
                    <select id="typeChoice">
                        <option value="text">💬 テキストチャンネル</option>
                        <option value="voice">🔊 通話チャンネル (VC)</option>
                        <option value="announcement">📢 お知らせチャンネル</option>
                        <option value="category">📁 カテゴリ</option>
                    </select>
                </div>
                <div class="form-group">
                    <label>チャンネル名（スペースまたはカンマ区切り）</label>
                    <input type="text" id="namesRaw" placeholder="例: 雑談 ゲーム 聞き専">
                </div>
                <div class="form-group">
                    <label>閲覧許可ロール（任意）</label>
                    <select id="roleId"><option value="">なし（全員閲覧可）</option></select>
                </div>
                <button class="btn" onclick="createChannels()">一気に作成する</button>
                <div id="status-msg"></div>
            </div>

            <div class="card">
                <h2>🖥️ リアルタイムコンソール</h2>
                <div class="console-box" id="console">
                    ${logs.map(l => `<div class="log-line ${l.includes('[ERROR]') ? 'log-error' : l.includes('[SUCCESS]') ? 'log-success' : ''}">${l}</div>`).join('')}
                </div>
                <button class="btn" style="margin-top: 10px; background-color: #4e5058;" onclick="fetchLogs()">🔄 ログを更新</button>
            </div>
        </div>

        <script>
            async function loadRoles() {
                const guildId = document.getElementById('guildId').value;
                if (!guildId) return;
                const res = await fetch('/api/roles/' + guildId);
                const roles = await res.json();
                const roleSelect = document.getElementById('roleId');
                roleSelect.innerHTML = '<option value="">なし（全員閲覧可）</option>' + 
                    roles.map(r => \`<option value="\${r.id}">@\${r.name}</option>\`).join('');
            }

            async function createChannels() {
                const guildId = document.getElementById('guildId').value;
                const typeChoice = document.getElementById('typeChoice').value;
                const namesRaw = document.getElementById('namesRaw').value;
                const roleId = document.getElementById('roleId').value;
                const msg = document.getElementById('status-msg');

                if (!namesRaw) { alert('チャンネル名を入力してください'); return; }
                msg.style.color = '#dbdee1';
                msg.textContent = '作成中...';

                const res = await fetch('/api/create', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ guildId, typeChoice, namesRaw, roleId })
                });
                const data = await res.json();
                if (data.success) {
                    msg.style.color = '#23a559';
                    msg.textContent = '✅ 完了しました！（' + data.count + '個作成）';
                    document.getElementById('namesRaw').value = '';
                } else {
                    msg.style.color = '#f23f43';
                    msg.textContent = '❌ エラー: ' + data.error;
                }
                fetchLogs();
            }

            async function fetchLogs() {
                const res = await fetch('/api/logs');
                const logList = await res.json();
                const box = document.getElementById('console');
                box.innerHTML = logList.map(l => 
                    \`<div class="log-line \${l.includes('[ERROR]') ? 'log-error' : l.includes('[SUCCESS]') ? 'log-success' : ''}">\${l}</div>\`
                ).join('');
                box.scrollTop = box.scrollHeight;
            }

            window.onload = () => {
                const box = document.getElementById('console');
                box.scrollTop = box.scrollHeight;
                setInterval(fetchLogs, 4000);
            };
        </script>
    </body>
    </html>
    `);
});

app.get('/api/logs', (req, res) => res.json(logs));

app.get('/api/roles/:guildId', (req, res) => {
    const client = global.discordClient;
    if (!client) return res.json([]);
    const guild = client.guilds.cache.get(req.params.guildId);
    if (!guild) return res.json([]);
    const roles = guild.roles.cache
        .filter(r => r.name !== '@everyone' && !r.managed)
        .map(r => ({ id: r.id, name: r.name }));
    res.json(roles);
});

app.post('/api/create', async (req, res) => {
    const client = global.discordClient;
    if (!client) return res.json({ success: false, error: 'Botが起動していません' });
    const { guildId, typeChoice, namesRaw, roleId } = req.body;
    const guild = client.guilds.cache.get(guildId);
    if (!guild) return res.json({ success: false, error: 'サーバーが見つかりません' });

    try {
        const result = await global.executeChannelCreation({
            guild,
            typeChoice,
            namesRaw,
            roleId,
            executorName: 'Webダッシュボード'
        });
        res.json({ success: true, count: result.createdList.length });
    } catch (err) {
        addLog(`ダッシュボード作成エラー: ${err.message}`, 'ERROR');
        res.json({ success: false, error: err.message });
    }
});

function keepAlive() {
    app.listen(PORT, () => {
        addLog(`Keep-Aliveサーバー＆ダッシュボードがポート ${PORT} で起動しました。`, 'SUCCESS');
    });
}

module.exports = { keepAlive, addLog };
