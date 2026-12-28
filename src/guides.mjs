export const website = "https://yomogi.ai";
export const categories = ["all", "overview", "meetings", "voice-typing", "privacy", "teams", "local-storage"];

export const guides = [
  {
    slug: "overview", category: "overview", url: website + "/#top",
    title: "Yomogi for desktop",
    summary: "Bot-free meeting notes and voice typing in a native Rust and GPUI app.",
    content: [
      "Yomogi runs without Electron or a bundled browser.",
      "Download for macOS on Apple silicon at https://download.yomogi.ai/latest/Yomogi-arm64.dmg",
      "Download for Windows on Arm at https://download.yomogi.ai/latest/Yomogi-arm64-setup.exe",
      "The Linux app has been built and tested, including voice typing on X11 and Wayland. Packages are in preparation.",
    ].join("\n"),
  },
  {
    slug: "meetings", category: "meetings", url: website + "/#recording",
    title: "Recording and live transcription",
    summary: "Record your microphone and system audio on two separate channels. No meeting bot joins the call.",
    content: [
      "Yomogi detects when an app starts using the microphone. Use the floating Nub at the screen edge to start recording and follow the live transcript.",
      "WebRTC AEC3 removes speaker echo from the microphone channel in software without lowering the microphone volume for other apps.",
      "It works with Zoom, Google Meet, Microsoft Teams, Slack huddles, Webex, FaceTime and browser tabs.",
    ].join("\n"),
  },
  {
    slug: "after-the-call", category: "meetings", url: website + "/#tour-title",
    title: "After the call",
    summary: "Turn meeting notes into a shareable summary and ask questions across notes.",
    content: "When the call ends, Yomogi combines your notes and the transcript into a summary, decisions and next steps with owners. Use templates for AI panels. If your workspace allows exports, copy a note as Markdown to share it. Ask questions across notes to find decisions from earlier meetings.",
  },
  {
    slug: "voice-typing", category: "voice-typing", url: website + "/#voice-typing",
    title: "Voice typing shortcuts and dictionary",
    summary: "Set up dictation shortcuts and learn how the voice typing dictionary differs from the meeting glossary.",
    content: [
      "Hold the shortcut for 300 ms to dictate. The defaults are fn on macOS, Left Ctrl + Left Win on Windows and Left Ctrl + Left Super on Linux. Double-tap for hands-free dictation.",
      "On Linux with Wayland, the desktop cannot register a modifier-only combination like Ctrl+Super as the default global shortcut. In the desktop portal shortcut dialog, assign a combination that includes a non-modifier key.",
      "To paste the last dictation again, press Left Ctrl + Left Cmd + V on macOS or Left Shift + Left Alt + Z on Windows and Linux.",
      "Voice typing uses a personal dictionary of up to 300 terms in voice-typing.db. Each term can have 2 to 50 characters and up to 6 words. Starred terms get priority. You can define replacements and correct misspellings.",
      "Voice typing can also use up to 40 context terms from the active screen.",
      "Meeting transcription and AI notes use a separate personal glossary of up to 30 terms, stored as userDictionary in yomogi.db.",
    ].join("\n"),
  },
  {
    slug: "privacy-and-ownership", category: "privacy", url: website + "/#ownership",
    title: "Audio privacy and note ownership",
    summary: "The speech server never saves audio. If voice typing fails or is cancelled, your device can keep encrypted audio so you can retry.",
    content: [
      "By default, Yomogi streams audio to the speech server. The server never saves audio and discards the stream within seconds of transcription.",
      "On Apple silicon, enable on-device Qwen3-ASR in Labs for offline transcription. Audio stays on your Mac.",
      "Your device does not save meeting audio. If voice typing fails or is cancelled, Yomogi can keep the audio locally for retry. Yomogi encrypts it with a key held in the OS keychain. The audio is eligible for deletion after 24 hours and removed during the next cleanup. To prevent this storage, set Auto-deletion period for voice typing history to Delete immediately.",
      "Summaries and chat require a model provider. Bring your own OpenRouter key (BYOK), encrypted with the OS keychain. A company workspace routes requests through its AI gateway.",
    ].join("\n"),
  },
  {
    slug: "teams-and-admin", category: "teams", url: website + "/#teams",
    title: "Workspace setup and administration",
    summary: "Verify your domain, connect SSO and SCIM, and manage AI usage and retention.",
    content: [
      "Create a workspace and verify the company domain with a DNS TXT record containing yomogi-verification=<token>.",
      "Configure SAML or OIDC single sign-on. Provision, update and deactivate users through SCIM at /scim/v2/Users.",
      "Choose allowed models and a monthly budget in the AI gateway. Review usage by member, day and model.",
      "Set retention policies for notes and transcripts. The audit log covers changes and sign-ins, including rejected attempts.",
      "Set an idle timeout and sign out individual devices. Roles are owner, admin and member. Invitations reserve a seat.",
    ].join("\n"),
  },
  {
    slug: "local-storage-and-mcp", category: "local-storage", url: website + "/#faq",
    title: "Local profiles and MCP access",
    summary: "Yomogi desktop v0.1.2 keeps personal notes and dictionaries outside MCP. Both MCP connections serve public guides only.",
    content: [
      "The desktop profile defaults to ~/Library/Application Support/yomogi on macOS, %APPDATA%\\yomogi on Windows and $XDG_CONFIG_HOME/yomogi on Linux (or ~/.config/yomogi if XDG_CONFIG_HOME is unset or relative). YOMOGI_PROFILE overrides this directory for the desktop app.",
      "Yomogi desktop v0.1.2 enforces workspace visibility and member export restrictions in the app. To preserve these controls, it does not expose personal meeting notes or dictionaries through MCP. If your workspace permits exports, you can copy a note as Markdown in the app.",
      "Connect to https://yomogi.ai/mcp (Streamable HTTP) or run the local stdio server from the official GitHub repository at https://github.com/n-asuy/yomogi-mcp. Both connections provide the same product specifications and setup guides. Neither connection reads your profile.",
    ].join("\n"),
  },
];

export function findGuides(items, { category, query, limit }) {
  const normalize = text => text.normalize("NFKC").toLowerCase();
  const words = query && normalize(query).trim().split(/\s+/);
  const matches = items.filter(guide => {
    if (category !== "all" && guide.category !== category) return false;
    if (!words) return true;
    const text = normalize(Object.values(guide).join(" "));
    return words.every(word => text.includes(word));
  });
  return {
    website_url: website,
    guides: words ? matches.slice(0, limit) : matches.map(({ content, ...summary }) => summary),
  };
}
