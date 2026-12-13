import asyncio
import os
import re
from typing import Optional
from aiohttp import web
import discord
from discord import app_commands

TOKEN = os.environ.get("TOKEN", "")
CLIENT_ID = os.environ.get("CLIENT_ID", "")
GUILD_ID = os.environ.get("GUILD_ID", "")
PORT = int(os.environ.get("PORT", "10000"))

intents = discord.Intents.default()
intents.members = True


class SerpentBot(discord.Client):
    def __init__(self):
        super().__init__(intents=intents)
        self.tree = app_commands.CommandTree(self)

    async def setup_hook(self):
        self.add_view(TicketPanelView())
        self.add_view(CloseTicketView())
        if GUILD_ID:
            guild = discord.Object(id=int(GUILD_ID))
            self.tree.copy_global_to(guild=guild)
            await self.tree.sync(guild=guild)
            print(f"Synced slash commands to guild {GUILD_ID}")
        else:
            await self.tree.sync()
            print("Synced slash commands globally")


client = SerpentBot()


async def start_keepalive_server():
    async def health(request: web.Request) -> web.Response:
        return web.Response(text="Bot is alive!")

    app = web.Application()
    app.router.add_get("/", health)
    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, "0.0.0.0", PORT)
    await site.start()
    print(f"Keep-alive server running on port {PORT}")


class CustomEmbedModal(discord.ui.Modal, title="Customize Your Embed"):
    embed_title = discord.ui.TextInput(
        label="Title",
        style=discord.TextStyle.short,
        required=True,
        max_length=256,
    )
    embed_desc = discord.ui.TextInput(
        label="Description",
        style=discord.TextStyle.paragraph,
        required=True,
        max_length=4000,
    )
    embed_color = discord.ui.TextInput(
        label="Hex Color (e.g. #5865F2)",
        style=discord.TextStyle.short,
        required=False,
        default="#5865F2",
        max_length=7,
    )
    embed_image = discord.ui.TextInput(
        label="Image URL (optional)",
        style=discord.TextStyle.short,
        required=False,
    )
    embed_footer = discord.ui.TextInput(
        label="Footer Text (optional)",
        style=discord.TextStyle.short,
        required=False,
        max_length=2048,
    )

    def __init__(self, target_channel: discord.abc.Messageable):
        super().__init__()
        self.target_channel = target_channel

    async def on_submit(self, interaction: discord.Interaction):
        raw_color = (self.embed_color.value or "#5865F2").strip()
        if re.fullmatch(r"#[0-9A-Fa-f]{6}", raw_color):
            color = discord.Color(int(raw_color[1:], 16))
        else:
            color = discord.Color.blurple()

        embed = discord.Embed(
            title=self.embed_title.value,
            description=self.embed_desc.value,
            color=color,
        )

        image_url = (self.embed_image.value or "").strip()
        if image_url.startswith(("https://", "http://")):
            embed.set_image(url=image_url)

        footer_text = (self.embed_footer.value or "").strip()
        if footer_text:
            embed.set_footer(text=footer_text)

        await self.target_channel.send(embed=embed)
        await interaction.response.send_message(
            "Custom embed posted anonymously.", ephemeral=True
        )


class EmbedBuilderButtonView(discord.ui.View):
    def __init__(self, target_channel: discord.abc.Messageable):
        super().__init__(timeout=300)
        self.target_channel = target_channel

    @discord.ui.button(label="Build Embed", style=discord.ButtonStyle.success)
    async def build_embed(
        self, interaction: discord.Interaction, button: discord.ui.Button
    ):
        await interaction.response.send_modal(CustomEmbedModal(self.target_channel))


class CloseTicketView(discord.ui.View):
    def __init__(self):
        super().__init__(timeout=None)

    @discord.ui.button(
        label="Close Ticket",
        style=discord.ButtonStyle.danger,
        custom_id="serpent_close_ticket",
    )
    async def close_ticket(
        self, interaction: discord.Interaction, button: discord.ui.Button
    ):
        await interaction.response.send_message(
            "Closing ticket in 3 seconds...", ephemeral=True
        )
        await asyncio.sleep(3)
        if isinstance(interaction.channel, discord.TextChannel):
            try:
                await interaction.channel.delete()
            except discord.DiscordException:
                pass


class TicketPanelView(discord.ui.View):
    def __init__(self):
        super().__init__(timeout=None)

    @discord.ui.button(
        label="Open Ticket",
        style=discord.ButtonStyle.primary,
        custom_id="serpent_open_ticket",
    )
    async def open_ticket(
        self, interaction: discord.Interaction, button: discord.ui.Button
    ):
        guild = interaction.guild
        if guild is None or client.user is None:
            return

        clean_name = re.sub(r"[^a-z0-9]", "", interaction.user.name.lower())
        channel_name = f"ticket-{clean_name or interaction.user.id}"

        existing = discord.utils.get(guild.text_channels, name=channel_name)
        if existing:
            await interaction.response.send_message(
                f"You already have an open ticket: {existing.mention}",
                ephemeral=True,
            )
            return

        overwrites = {
            guild.default_role: discord.PermissionOverwrite(view_channel=False),
            interaction.user: discord.PermissionOverwrite(
                view_channel=True, send_messages=True, read_message_history=True
            ),
            guild.me or client.user: discord.PermissionOverwrite(
                view_channel=True, send_messages=True, manage_channels=True
            ),
        }

        ticket_channel = await guild.create_text_channel(
            name=channel_name, overwrites=overwrites
        )
        await ticket_channel.send(
            f"Hello {interaction.user.mention}, staff will assist you here shortly.",
            view=CloseTicketView(),
        )
        await interaction.response.send_message(
            f"Ticket created: {ticket_channel.mention}", ephemeral=True
        )


@client.event
async def on_ready():
    await start_keepalive_server()
    print(f"Bot online as {client.user}")


@client.tree.command(name="say", description="Send an anonymous message as the bot")
@app_commands.describe(text="Message to send")
@app_commands.default_permissions(manage_messages=True)
async def say(interaction: discord.Interaction, text: str):
    if interaction.channel is None or not isinstance(
        interaction.channel, discord.abc.Messageable
    ):
        await interaction.response.send_message(
            "Cannot send messages in this channel.", ephemeral=True
        )
        return
    await interaction.channel.send(text)
    await interaction.response.send_message("Sent anonymously.", ephemeral=True)


@client.tree.command(name="dm", description="Send a private DM to a user")
@app_commands.describe(user="User to DM", message="Message text")
@app_commands.default_permissions(moderate_members=True)
async def dm(interaction: discord.Interaction, user: discord.User, message: str):
    guild_name = interaction.guild.name if interaction.guild else "the server"
    try:
        await user.send(f"**Message from {guild_name}:**\n{message}")
        await interaction.response.send_message(
            f"DM sent to {user}.", ephemeral=True
        )
    except discord.DiscordException:
        await interaction.response.send_message(
            f"Could not DM {user} (their DMs may be closed).", ephemeral=True
        )


@client.tree.command(name="announce", description="Post an announcement anonymously")
@app_commands.describe(
    channel="Target channel",
    title="Announcement title",
    message="Announcement body",
    ping_everyone="Ping @everyone?",
)
@app_commands.default_permissions(manage_messages=True)
async def announce(
    interaction: discord.Interaction,
    channel: discord.TextChannel,
    title: str,
    message: str,
    ping_everyone: bool = False,
):
    embed = discord.Embed(
        title=title,
        description=message,
        color=discord.Color.gold(),
        timestamp=discord.utils.utcnow(),
    )
    allowed = discord.AllowedMentions(everyone=ping_everyone)
    content = "@everyone" if ping_everyone else None
    await channel.send(content=content, embed=embed, allowed_mentions=allowed)
    await interaction.response.send_message(
        f"Announcement posted in {channel.mention}.", ephemeral=True
    )


@client.tree.command(name="ban", description="DM a user the reason and ban them")
@app_commands.describe(user="Member to ban", reason="Ban reason")
@app_commands.default_permissions(ban_members=True)
async def ban(
    interaction: discord.Interaction,
    user: discord.Member,
    reason: Optional[str] = "No reason provided",
):
    guild = interaction.guild
    if guild is None:
        return

    dm_status = "and sent a DM."
    try:
        await user.send(
            f"You have been banned from **{guild.name}**.\n**Reason:** {reason}"
        )
    except discord.DiscordException:
        dm_status = "(could not send DM)."

    await user.ban(reason=reason)
    await interaction.response.send_message(
        f"Banned **{user}** {dm_status}", ephemeral=True
    )


@client.tree.command(
    name="ticket-panel", description="Post the support ticket panel in this channel"
)
@app_commands.default_permissions(administrator=True)
async def ticket_panel(interaction: discord.Interaction):
    if interaction.channel is None or not isinstance(
        interaction.channel, discord.abc.Messageable
    ):
        return
    embed = discord.Embed(
        title="Support Tickets",
        description="Click **Open Ticket** below to start a private support channel.",
        color=discord.Color.green(),
    )
    await interaction.channel.send(embed=embed, view=TicketPanelView())
    await interaction.response.send_message("Ticket panel posted.", ephemeral=True)


@client.tree.command(
    name="embed-panel", description="Open a customizable embed builder panel"
)
@app_commands.default_permissions(manage_messages=True)
async def embed_panel(interaction: discord.Interaction):
    if interaction.channel is None or not isinstance(
        interaction.channel, discord.abc.Messageable
    ):
        return
    embed = discord.Embed(
        title="Custom Embed Builder",
        description="Click **Build Embed** to customize the title, description, color, image, and footer.",
        color=discord.Color.blurple(),
    )
    await interaction.response.send_message(
        embed=embed,
        view=EmbedBuilderButtonView(interaction.channel),
        ephemeral=True,
    )


if not TOKEN:
    raise RuntimeError("Missing TOKEN environment variable.")

client.run(TOKEN)
