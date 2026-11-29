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

const client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers]
});

global.discordClient = client;

const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;

// チャンネル一括作成ロジック（カテゴリ連携対応）
async function executeChannelCreation({ guild, typeChoice, namesRaw, roleId, categoryId, executorName }) {
    const channelNames = namesRaw
        .split(/[\s,、]+/)
        .map(name => name.trim())
        .filter(name => name.length > 0);

    if (channelNames.length === 0) {
        throw new Error('チャンネル名が正しく入力されていません。');
    }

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

    if (channelType === ChannelType.GuildAnnouncement && !guild.features.includes('COMMUNITY')) {
        throw new Error('お知らせチャンネルを作成するには、サーバー設定から「コミュニティを有効にする」をONにする必要があります。');
    }

    const permissionOverwrites = [];
    let targetRole = null;
    if (roleId) {
        targetRole = guild.roles.cache.get(roleId);
        if (targetRole) {
            permissionOverwrites.push(
                { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
                { 
                    id: targetRole.id, 
                    allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak, PermissionFlagsBits.SendMessages] 
                },
                { id: client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ManageChannels] }
            );
        }
    }

    addLog(`[${guild.name}] ${executorName} が ${channelNames.length}個の「${typeLabel}」を作成開始...`);

    const createdList = [];
    const failedList = [];

    for (const name of channelNames) {
        try {
            const created = await guild.channels.create({
                name: name,
                type: channelType,
                parent: (channelType !== ChannelType.GuildCategory && categoryId) ? categoryId : null,
                permissionOverwrites: permissionOverwrites
            });
            createdList.push(created);
            addLog(`作成成功: #${name} (${typeLabel})`, 'SUCCESS');
        } catch (err) {
            failedList.push(name);
            addLog(`作成失敗: ${name} - ${err.message}`, 'ERROR');
        }
    }

    return { createdList, failedList, typeLabel, targetRole };
}

global.executeChannelCreation = executeChannelCreation;

// スラッシュコマンド定義
const commands = [
    new SlashCommandBuilder()
        .setName('create-channels')
        .setDescription('チャンネルやVCを一気にまとめて作成し、カテゴリに紐付けます')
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
                .setDescription('チャンネル名をスペースかカンマ区切りで入力')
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
        .setDescription('サーバーのメンバー数やロール数を表示するカウンターVCを自動作成します')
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

client.once('ready', async () => {
    addLog(`Discordログイン完了: ${client.user.tag} (karaage-official-bot)`, 'SUCCESS');
    const rest = new REST({ version: '10' }).setToken(TOKEN);
    try {
        await rest.put(Routes.applicationCommands(CLIENT_ID), { body: commands });
        addLog('スラッシュコマンドの登録が完了しました！', 'SUCCESS');
    } catch (error) {
        addLog(`コマンド登録エラー: ${error.message}`, 'ERROR');
    }
});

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
                .setDescription('指定されたチャンネルの一括作成とカテゴリ連携が完了しました。')
                .setColor(0x23a559)
                .addFields(
                    { name: '種類', value: result.typeLabel, inline: true },
                    { name: '親カテゴリ', value: parentCategory ? `${parentCategory.name}` : 'なし', inline: true },
                    { name: '指定ロール', value: result.targetRole ? `${result.targetRole}` : 'なし（全員閲覧可）', inline: true },
                    { name: '作成されたチャンネル', value: result.createdList.length > 0 ? result.createdList.map(c => c.toString()).join('\n') : 'なし' }
                )
                .setFooter({ text: 'karaage-official-bot チャンネル管理' })
                .setTimestamp();

            if (result.failedList.length > 0) {
                embed.addFields({ name: '⚠️ 作成失敗', value: result.failedList.join(', ') });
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

            // 誰も接続できない（見る専用の）VCとしてメンバー数とロール数を作成
            const memberChannel = await guild.channels.create({
                name: `👥 メンバー数: ${memberCount}人`,
                type: ChannelType.GuildVoice,
                parent: parentCategory ? parentCategory.id : null,
                permissionOverwrites: [
                    { id: guild.id, deny: [PermissionFlagsBits.Connect] } // 接続禁止（カウンター表示用）
                ]
            });

            const roleChannel = await guild.channels.create({
                name: `🛡️ ロール数: ${roleCount}個`,
                type: ChannelType.GuildVoice,
                parent: parentCategory ? parentCategory.id : null,
                permissionOverwrites: [
                    { id: guild.id, deny: [PermissionFlagsBits.Connect] }
                ]
            });

            addLog(`[${guild.name}] カウンターチャンネルを作成しました`, 'SUCCESS');
            await interaction.editReply(`✅ サーバーの人数やロール数を表示するカウンターチャンネルを作成しました！\n・${memberChannel.toString()}\n・${roleChannel.toString()}`);
        } catch (err) {
            addLog(`カウンター作成エラー: ${err.message}`, 'ERROR');
            await interaction.editReply(`❌ **エラー:** カウンターの作成に失敗しました (${err.message})`);
        }
    } else if (interaction.commandName === 'rename-channel') {
        await interaction.deferReply({ ephemeral: true });
        const targetChannel = interaction.options.getChannel('channel');
        const newName = interaction.options.getString('new_name');

        try {
            const oldName = targetChannel.name;
            await targetChannel.setName(newName);
            addLog(`[${interaction.guild.name}] ${interaction.user.tag} がチャンネル名を変更: #${oldName} → #${newName}`, 'SUCCESS');
            await interaction.editReply(`✅ チャンネル名を **#${oldName}** から **#${newName}** に変更しました！`);
        } catch (err) {
            addLog(`チャンネル名変更エラー: ${err.message}`, 'ERROR');
            await interaction.editReply(`❌ **エラー:** チャンネル名の変更に失敗しました (${err.message})`);
        }
    } else if (interaction.commandName === 'delete-channel') {
        await interaction.deferReply({ ephemeral: true });
        const targetChannel = interaction.options.getChannel('channel');

        try {
            const channelName = targetChannel.name;
            await targetChannel.delete();
            addLog(`[${interaction.guild.name}] ${interaction.user.tag} がチャンネルを削除: #${channelName}`, 'SUCCESS');
            await interaction.editReply(`✅ チャンネル **#${channelName}** を削除しました。`);
        } catch (err) {
            addLog(`チャンネル削除エラー: ${err.message}`, 'ERROR');
            await interaction.editReply(`❌ **エラー:** チャンネルの削除に失敗しました (${err.message})`);
        }
    }
});

keepAlive();
client.login(TOKEN);
