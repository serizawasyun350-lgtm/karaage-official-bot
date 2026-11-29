const {
    Client,
    GatewayIntentBits,
    REST,
    Routes,
    SlashCommandBuilder,
    ChannelType,
    PermissionFlagsBits,
    EmbedBuilder
} = require('discord.js');
const { keepAlive, addLog } = require('./keep.alive.js');

// 標準インテントのみで確実に起動・動作させる設定
const client = new Client({
    intents: [GatewayIntentBits.Guilds]
});

global.discordClient = client;

const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;

// ==========================================
// チャンネル一括作成の本体処理
// ==========================================
async function executeChannelCreation({ guild, typeChoice, namesRaw, roleId, categoryId, executorName }) {
    // 1. Bot自身の権限チェック
    const botMember = await guild.members.fetchMe();
    if (!botMember.permissions.has(PermissionFlagsBits.ManageChannels)) {
        throw new Error('Botに「チャンネルの管理」権限がありません！サーバー設定からBotのロールに管理者権限を付与してください。');
    }

    // 2. チャンネル名の分割（全角・半角スペース、カンマ、改行に対応）
    const channelNames = namesRaw
        .split(/[\s,、\n]+/)
        .map(name => name.trim())
        .filter(name => name.length > 0);

    if (channelNames.length === 0) {
        throw new Error('作成するチャンネル名が入力されていません。');
    }

    // 3. チャンネル種類の判定
    let channelType = ChannelType.GuildText;
    let typeLabel = '💬 テキストチャンネル';
    if (typeChoice === 'voice') {
        channelType = ChannelType.GuildVoice;
        typeLabel = '🔊 通話チャンネル (VC)';
    } else if (typeChoice === 'announcement') {
        channelType = ChannelType.GuildAnnouncement;
        typeLabel = '📢 お知らせチャンネル';
    } else if (typeChoice === 'category') {
        channelType = ChannelType.GuildCategory;
        typeLabel = '📁 カテゴリ';
    }

    // お知らせチャンネルのチェック
    if (channelType === ChannelType.GuildAnnouncement && !guild.features.includes('COMMUNITY')) {
        throw new Error('お知らせチャンネルを作るには、サーバー設定で「コミュニティを有効にする」をONにする必要があります。');
    }

    // 4. ロール制限（プライベート化）の設定
    const permissionOverwrites = [];
    let targetRole = null;
    if (roleId) {
        targetRole = guild.roles.cache.get(roleId);
        if (targetRole) {
            permissionOverwrites.push(
                {
                    id: guild.id, // @everyone を非表示
                    deny: [PermissionFlagsBits.ViewChannel],
                },
                {
                    id: targetRole.id, // 指定ロールに許可
                    allow: [
                        PermissionFlagsBits.ViewChannel,
                        PermissionFlagsBits.Connect,
                        PermissionFlagsBits.Speak,
                        PermissionFlagsBits.SendMessages
                    ],
                },
                {
                    id: client.user.id, // Bot自身は見失わないように許可
                    allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ManageChannels],
                }
            );
        }
    }

    addLog(`[${guild.name}] ${executorName} が ${channelNames.length}個の「${typeLabel}」を作成開始...`);

    const createdList = [];
    const failedList = [];

    // 5. 1つずつ確実に作成を実行
    for (const rawName of channelNames) {
        try {
            // Discordのテキストチャンネルは自動で小文字・ハイフンになるため整形
            const formattedName = (channelType === ChannelType.GuildText || channelType === ChannelType.GuildAnnouncement)
                ? rawName.toLowerCase().replace(/\s+/g, '-')
                : rawName;

            const createOptions = {
                name: formattedName,
                type: channelType,
            };

            // カテゴリ以外の作成時、親カテゴリが指定されていれば紐付け
            if (channelType !== ChannelType.GuildCategory && categoryId) {
                createOptions.parent = categoryId;
            }

            // ロール制限がある場合のみ権限を上書き設定
            if (permissionOverwrites.length > 0) {
                createOptions.permissionOverwrites = permissionOverwrites;
            }

            const created = await guild.channels.create(createOptions);
            createdList.push(created);
            addLog(`作成成功: ${created.name} (${typeLabel})`, 'SUCCESS');
        } catch (err) {
            failedList.push(`${rawName} (${err.message})`);
            addLog(`作成失敗: ${rawName} - ${err.message}`, 'ERROR');
        }
    }

    if (createdList.length === 0 && failedList.length > 0) {
        throw new Error(`すべての作成に失敗しました: ${failedList[0]}`);
    }

    return { createdList, failedList, typeLabel, targetRole };
}

global.executeChannelCreation = executeChannelCreation;

// ==========================================
// スラッシュコマンド定義
// ==========================================
const commands = [
    new SlashCommandBuilder()
        .setName('create-channels')
        .setDescription('チャンネルやVCを一気にまとめて作成します')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
        .addStringOption(option =>
            option.setName('type')
                .setDescription('作成するチャンネルの種類を選択')
                .setRequired(true)
                .addChoices(
                    { name: '💬 テキストチャンネル', value: 'text' },
                    { name: '🔊 通話チャンネル (VC)', value: 'voice' },
                    { name: '📢 お知らせチャンネル', value: 'announcement' },
                    { name: '📁 カテゴリ', value: 'category' }
                )
        )
        .addStringOption(option =>
            option.setName('names')
                .setDescription('作成する名前をスペースかカンマ区切りで入力（例: 雑談 ゲーム 募集）')
                .setRequired(true)
        )
        .addRoleOption(option =>
            option.setName('role')
                .setDescription('閲覧できるロールを指定（任意・プライベート化）')
                .setRequired(false)
        )
        .addChannelOption(option =>
            option.setName('category')
                .setDescription('作成したチャンネルを入れる親カテゴリ（任意）')
                .addChannelTypes(ChannelType.GuildCategory)
                .setRequired(false)
        ),
    new SlashCommandBuilder()
        .setName('setup-counter')
        .setDescription('サーバーの人数やロール数を表示するカウンターVCを作成します')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
        .addChannelOption(option =>
            option.setName('category')
                .setDescription('カウンターを配置するカテゴリ（任意）')
                .addChannelTypes(ChannelType.GuildCategory)
                .setRequired(false)
        ),
    new SlashCommandBuilder()
        .setName('rename-channel')
        .setDescription('指定したチャンネルの名前を変更します')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
        .addChannelOption(option => option.setName('channel').setDescription('変更するチャンネル').setRequired(true))
        .addStringOption(option => option.setName('new_name').setDescription('新しいチャンネル名').setRequired(true)),
    new SlashCommandBuilder()
        .setName('delete-channel')
        .setDescription('指定したチャンネルを削除します')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
        .addChannelOption(option => option.setName('channel').setDescription('削除するチャンネル').setRequired(true))
].map(cmd => cmd.toJSON());

// Bot起動時の処理
client.once('ready', async () => {
    addLog(`Discordログイン完了: ${client.user.tag} (karaage-official-bot)`, 'SUCCESS');
    
    if (!TOKEN || !CLIENT_ID) {
        addLog('環境変数 DISCORD_TOKEN または CLIENT_ID が設定されていません！', 'ERROR');
        return;
    }

    const rest = new REST({ version: '10' }).setToken(TOKEN);
    try {
        addLog('スラッシュコマンドをDiscordに登録中...');
        await rest.put(Routes.applicationCommands(CLIENT_ID), { body: commands });
        addLog('スラッシュコマンドの登録が完了しました！', 'SUCCESS');
    } catch (error) {
        addLog(`コマンド登録エラー: ${error.message}`, 'ERROR');
    }
});

// コマンド実行時の処理
client.on('interactionCreate', async interaction => {
    if (!interaction.isChatInputCommand()) return;

    if (interaction.commandName === 'create-channels') {
        await interaction.deferReply();

        const typeChoice = interaction.options.getString('type');
        const namesRaw = interaction.options.getString('names');
        const targetRole = interaction.options.getRole('role');
        const parentCategory = interaction.options.getChannel('category');

        try {
            const result = await executeChannelCreation({
                guild: interaction.guild,
                typeChoice,
                namesRaw,
                roleId: targetRole ? targetRole.id : null,
                categoryId: parentCategory ? parentCategory.id : null,
                executorName: interaction.user.tag
            });

            const embed = new EmbedBuilder()
                .setTitle('✅ 完了しました！')
                .setDescription('指定されたチャンネルの一括作成が完了しました。')
                .setColor(0x23a559)
                .addFields(
                    { name: '種類', value: result.typeLabel, inline: true },
                    { name: '親カテゴリ', value: parentCategory ? `${parentCategory.name}` : 'なし', inline: true },
                    { name: '指定ロール', value: result.targetRole ? `${result.targetRole}` : 'なし（全員閲覧可）', inline: true },
                    { name: '作成されたチャンネル', value: result.createdList.map(c => c.toString()).join('\n') }
                )
                .setFooter({ text: 'karaage-official-bot チャンネル管理' })
                .setTimestamp();

            if (result.failedList.length > 0) {
                embed.addFields({ name: '⚠️ 一部作成失敗', value: result.failedList.join('\n') });
                embed.setColor(0xf0b232);
            }

            await interaction.editReply({ content: '完了しました！', embeds: [embed] });
        } catch (err) {
            addLog(`コマンド実行エラー: ${err.message}`, 'ERROR');
            await interaction.editReply(`❌ **エラー:** ${err.message}`);
        }
    } else if (interaction.commandName === 'setup-counter') {
        await interaction.deferReply({ ephemeral: true });
        const parentCategory = interaction.options.getChannel('category');

        try {
            const guild = interaction.guild;
            const memberCount = guild.memberCount;
            const roleCount = guild.roles.cache.size;

            const memberChannel = await guild.channels.create({
                name: `👥 メンバー数: ${memberCount}人`,
                type: ChannelType.GuildVoice,
                parent: parentCategory ? parentCategory.id : null,
                permissionOverwrites: [{ id: guild.id, deny: [PermissionFlagsBits.Connect] }]
            });

            const roleChannel = await guild.channels.create({
                name: `🛡️ ロール数: ${roleCount}個`,
                type: ChannelType.GuildVoice,
                parent: parentCategory ? parentCategory.id : null,
                permissionOverwrites: [{ id: guild.id, deny: [PermissionFlagsBits.Connect] }]
            });

            addLog(`[${guild.name}] カウンターチャンネルを作成しました`, 'SUCCESS');
            await interaction.editReply(`✅ カウンターチャンネルを作成しました！\n・${memberChannel.toString()}\n・${roleChannel.toString()}`);
        } catch (err) {
            addLog(`カウンター作成エラー: ${err.message}`, 'ERROR');
            await interaction.editReply(`❌ **エラー:** ${err.message}`);
        }
    } else if (interaction.commandName === 'rename-channel') {
        await interaction.deferReply({ ephemeral: true });
        const targetChannel = interaction.options.getChannel('channel');
        const newName = interaction.options.getString('new_name');

        try {
            const oldName = targetChannel.name;
            await targetChannel.setName(newName);
            addLog(`[${interaction.guild.name}] チャンネル名変更: #${oldName} → #${newName}`, 'SUCCESS');
            await interaction.editReply(`✅ チャンネル名を **#${oldName}** から **#${newName}** に変更しました！`);
        } catch (err) {
            addLog(`チャンネル名変更エラー: ${err.message}`, 'ERROR');
            await interaction.editReply(`❌ **エラー:** ${err.message}`);
        }
    } else if (interaction.commandName === 'delete-channel') {
        await interaction.deferReply({ ephemeral: true });
        const targetChannel = interaction.options.getChannel('channel');

        try {
            const channelName = targetChannel.name;
            await targetChannel.delete();
            addLog(`[${interaction.guild.name}] チャンネル削除: #${channelName}`, 'SUCCESS');
            await interaction.editReply(`✅ チャンネル **#${channelName}** を削除しました。`);
        } catch (err) {
            addLog(`チャンネル削除エラー: ${err.message}`, 'ERROR');
            await interaction.editReply(`❌ **エラー:** ${err.message}`);
        }
    }
});

// Webサーバー起動
keepAlive();

// Botログイン（エラーログ出力付き）
if (TOKEN) {
    client.login(TOKEN).catch(err => {
        addLog(`Discordログイン失敗: ${err.message}`, 'ERROR');
    });
} else {
    addLog('環境変数 DISCORD_TOKEN が未設定のためログインできません。', 'ERROR');
}
