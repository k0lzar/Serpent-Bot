require('dotenv').config();
const http = require('http');

// 1. Keep-Alive Web Server for Render + UptimeRobot
const PORT = process.env.PORT || 3000;
http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('Bot is online!');
}).listen(PORT, () => {
  console.log(`Web server listening on port ${PORT}`);
});

const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  PermissionFlagsBits,
  ChannelType,
  MessageFlags
} = require('discord.js');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers
  ]
});

// 2. Slash Commands Definition
const commands = [
  new SlashCommandBuilder()
    .setName('say')
    .setDescription('Send an anonymous message as the bot')
    .addStringOption(o => o.setName('text').setDescription('Message to send').setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),

  new SlashCommandBuilder()
    .setName('dm')
    .setDescription('Send a private DM to a user')
    .addUserOption(o => o.setName('user').setDescription('User to DM').setRequired(true))
    .addStringOption(o => o.setName('message').setDescription('Message text').setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),

  new SlashCommandBuilder()
    .setName('announce')
    .setDescription('Post an announcement anonymously')
    .addChannelOption(o => o.setName('channel').setDescription('Target channel').setRequired(true))
    .addStringOption(o => o.setName('title').setDescription('Announcement title').setRequired(true))
    .addStringOption(o => o.setName('message').setDescription('Announcement body').setRequired(true))
    .addBooleanOption(o => o.setName('ping_everyone').setDescription('Ping @everyone?'))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),

  new SlashCommandBuilder()
    .setName('ban')
    .setDescription('DM a user the reason and ban them')
    .addUserOption(o => o.setName('user').setDescription('Member to ban').setRequired(true))
    .addStringOption(o => o.setName('reason').setDescription('Ban reason'))
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers),

  new SlashCommandBuilder()
    .setName('ticket-panel')
    .setDescription('Post the support ticket panel in this channel')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('embed-panel')
    .setDescription('Open a customizable embed builder panel')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),

  new SlashCommandBuilder()
    .setName('make-channel')
    .setDescription('Create a new text or voice channel')
    .addStringOption(o => o.setName('name').setDescription('Channel name').setRequired(true))
    .addStringOption(o =>
      o.setName('type')
        .setDescription('Channel type')
        .addChoices(
          { name: 'Text Channel', value: 'text' },
          { name: 'Voice Channel', value: 'voice' }
        )
    )
    .addChannelOption(o =>
      o.setName('category')
        .setDescription('Optional category')
        .addChannelTypes(ChannelType.GuildCategory)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
].map(c => c.toJSON());

// 3. Register Commands on Startup
client.once('clientReady', async (readyClient) => {
  const rest = new REST({ version: '10' }).setToken(process.env.TOKEN);
  await rest.put(
    Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID),
    { body: commands }
  );
  console.log(`Bot online as ${readyClient.user.tag}`);
});

// 4. Handle Commands, Buttons, and Modals
client.on('interactionCreate', async (interaction) => {
  // --- SLASH COMMANDS ---
  if (interaction.isChatInputCommand()) {
    const cmd = interaction.commandName;

    // /say
    if (cmd === 'say') {
      const text = interaction.options.getString('text');
      await interaction.channel.send(text);
      await interaction.reply({ content: 'Sent anonymously.', flags: MessageFlags.Ephemeral });
    }

    // /dm
    if (cmd === 'dm') {
      const user = interaction.options.getUser('user');
      const message = interaction.options.getString('message');

      try {
        await user.send(`**Message from ${interaction.guild.name}:**\n${message}`);
        await interaction.reply({ content: `DM sent to ${user.tag}.`, flags: MessageFlags.Ephemeral });
      } catch {
        await interaction.reply({ content: `Could not DM ${user.tag} (their DMs are closed).`, flags: MessageFlags.Ephemeral });
      }
    }

    // /announce
    if (cmd === 'announce') {
      const channel = interaction.options.getChannel('channel');
      const title = interaction.options.getString('title');
      const message = interaction.options.getString('message');
      const pingEveryone = interaction.options.getBoolean('ping_everyone') || false;

      const embed = new EmbedBuilder()
        .setTitle(title)
        .setDescription(message)
        .setColor('#FEE75C')
        .setTimestamp();

      await channel.send({
        content: pingEveryone ? '@everyone' : undefined,
        embeds: [embed]
      });

      await interaction.reply({ content: `Announcement posted in ${channel}.`, flags: MessageFlags.Ephemeral });
    }

    // /ban
    if (cmd === 'ban') {
      const target = interaction.options.getUser('user');
      const reason = interaction.options.getString('reason') || 'No reason provided';
      const member = await interaction.guild.members.fetch(target.id).catch(() => null);

      if (!member || !member.bannable) {
        return interaction.reply({ content: 'I cannot ban that user.', flags: MessageFlags.Ephemeral });
      }

      let dmStatus = 'and sent a DM.';
      try {
        await target.send(`You have been banned from **${interaction.guild.name}**.\n**Reason:** ${reason}`);
      } catch {
        dmStatus = '(could not send DM).';
      }

      await member.ban({ reason });
      await interaction.reply({ content: `Banned **${target.tag}** ${dmStatus}`, flags: MessageFlags.Ephemeral });
    }

    // /ticket-panel
    if (cmd === 'ticket-panel') {
      const embed = new EmbedBuilder()
        .setTitle('Support Tickets')
        .setDescription('Click **Open Ticket** below to start a private support channel with staff.')
        .setColor('#57F287');

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('open_ticket')
          .setLabel('Open Ticket')
          .setStyle(ButtonStyle.Primary)
      );

      await interaction.channel.send({ embeds: [embed], components: [row] });
      await interaction.reply({ content: 'Ticket panel posted.', flags: MessageFlags.Ephemeral });
    }

    // /embed-panel
    if (cmd === 'embed-panel') {
      const embed = new EmbedBuilder()
        .setTitle('Custom Embed Builder')
        .setDescription('Click **Build Embed** to customize the title, message, color, image, and footer.')
        .setColor('#5865F2');

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('open_embed_modal')
          .setLabel('Build Embed')
          .setStyle(ButtonStyle.Success)
      );

      await interaction.reply({ embeds: [embed], components: [row], flags: MessageFlags.Ephemeral });
    }

    // /make-channel
    if (cmd === 'make-channel') {
      const rawName = interaction.options.getString('name');
      const typeChoice = interaction.options.getString('type') || 'text';
      const category = interaction.options.getChannel('category');

      const channelName = rawName
        .toLowerCase()
        .trim()
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9-_]/g, '');

      if (!channelName) {
        return interaction.reply({ content: 'Invalid channel name.', flags: MessageFlags.Ephemeral });
      }

      const created = await interaction.guild.channels.create({
        name: channelName,
        type: typeChoice === 'voice' ? ChannelType.GuildVoice : ChannelType.GuildText,
        parent: category ? category.id : null
      });

      await interaction.reply({ content: `Created channel ${created}.`, flags: MessageFlags.Ephemeral });
    }
  }

  // --- BUTTONS ---
  if (interaction.isButton()) {
    // Open Ticket
    if (interaction.customId === 'open_ticket') {
      const cleanName = interaction.user.username.toLowerCase().replace(/[^a-z0-9]/g, '');
      const channelName = `ticket-${cleanName}`;

      const existing = interaction.guild.channels.cache.find(c => c.name === channelName);
      if (existing) {
        return interaction.reply({ content: `You already have an open ticket: ${existing}`, flags: MessageFlags.Ephemeral });
      }

      const ticketChannel = await interaction.guild.channels.create({
        name: channelName,
        type: ChannelType.GuildText,
        permissionOverwrites: [
          { id: interaction.guild.id, deny: [PermissionFlagsBits.ViewChannel] },
          { id: interaction.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] },
          { id: client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] }
        ]
      });

      const closeRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('close_ticket')
          .setLabel('Close Ticket')
          .setStyle(ButtonStyle.Danger)
      );

      await ticketChannel.send({
        content: `Hello ${interaction.user}, staff will assist you here shortly.`,
        components: [closeRow]
      });

      await interaction.reply({ content: `Ticket created: ${ticketChannel}`, flags: MessageFlags.Ephemeral });
    }

    // Close Ticket
    if (interaction.customId === 'close_ticket') {
      await interaction.reply({ content: 'Closing ticket in 3 seconds...', flags: MessageFlags.Ephemeral });
      setTimeout(() => interaction.channel.delete().catch(() => {}), 3000);
    }

    // Open Custom Embed Modal
    if (interaction.customId === 'open_embed_modal') {
      const modal = new ModalBuilder()
        .setCustomId('custom_embed_modal')
        .setTitle('Customize Your Embed');

      const titleInput = new TextInputBuilder()
        .setCustomId('embed_title')
        .setLabel('Title')
        .setStyle(TextInputStyle.Short)
        .setRequired(true);

      const descInput = new TextInputBuilder()
        .setCustomId('embed_desc')
        .setLabel('Description')
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(true);

      const colorInput = new TextInputBuilder()
        .setCustomId('embed_color')
        .setLabel('Hex Color (e.g. #5865F2 or #FF5555)')
        .setStyle(TextInputStyle.Short)
        .setValue('#5865F2')
        .setRequired(false);

      const imageInput = new TextInputBuilder()
        .setCustomId('embed_image')
        .setLabel('Image URL (optional)')
        .setStyle(TextInputStyle.Short)
        .setRequired(false);

      const footerInput = new TextInputBuilder()
        .setCustomId('embed_footer')
        .setLabel('Footer Text (optional)')
        .setStyle(TextInputStyle.Short)
        .setRequired(false);

      modal.addComponents(
        new ActionRowBuilder().addComponents(titleInput),
        new ActionRowBuilder().addComponents(descInput),
        new ActionRowBuilder().addComponents(colorInput),
        new ActionRowBuilder().addComponents(imageInput),
        new ActionRowBuilder().addComponents(footerInput)
      );

      await interaction.showModal(modal);
    }
  }

  // --- MODAL SUBMIT (POSTS EMBED ANONYMOUSLY) ---
  if (interaction.isModalSubmit() && interaction.customId === 'custom_embed_modal') {
    const title = interaction.fields.getTextInputValue('embed_title');
    const description = interaction.fields.getTextInputValue('embed_desc');
    const rawColor = interaction.fields.getTextInputValue('embed_color').trim();
    const imageUrl = interaction.fields.getTextInputValue('embed_image').trim();
    const footerText = interaction.fields.getTextInputValue('embed_footer').trim();

    const validHex = /^#[0-9A-Fa-f]{6}$/.test(rawColor) ? rawColor : '#5865F2';

    const embed = new EmbedBuilder()
      .setTitle(title)
      .setDescription(description)
      .setColor(validHex);

    if (imageUrl) {
      try {
        embed.setImage(imageUrl);
      } catch {
        // Ignore invalid URL
      }
    }

    if (footerText) {
      embed.setFooter({ text: footerText });
    }

    await interaction.channel.send({ embeds: [embed] });
    await interaction.reply({ content: 'Custom embed posted anonymously.', flags: MessageFlags.Ephemeral });
  }
});

client.login(process.env.TOKEN);
