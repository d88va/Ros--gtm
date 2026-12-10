// One small component that turns a channel id into its icon. Unknown ids get a generic share icon,
// so adding a channel to the config can never break the page. Icons only identify the channel.
import { FaLinkedin, FaWhatsapp, FaYoutube } from "react-icons/fa6";
import { Mail, Users, Share2, Target, Megaphone, MailPlus, Copy, type LucideIcon } from "lucide-react";

const ICONS: Record<string, { Icon: React.ElementType; color: string }> = {
  linkedin: { Icon: FaLinkedin, color: "#0a66c2" },
  whatsapp: { Icon: FaWhatsapp, color: "#1fa855" },
  short_video: { Icon: FaYoutube, color: "#d62b2b" },
  email: { Icon: Mail, color: "#7a5560" },
  community: { Icon: Users, color: "#7a5560" },
};

export default function ChannelIcon({ channelId, size = 20 }: { channelId: string; size?: number }) {
  const { Icon, color } = ICONS[channelId] ?? { Icon: Share2, color: "#7a5560" };
  return (
    <span className="chan-icon" style={{ color }} aria-hidden="true">
      <Icon size={size} />
    </span>
  );
}

const GOAL_ICONS: Record<string, LucideIcon> = { leads: Target, awareness: Megaphone, list: MailPlus };
export function GoalIcon({ id }: { id: string }) {
  const Icon = GOAL_ICONS[id] ?? Target;
  return <Icon size={20} aria-hidden="true" className="goal-icon" />;
}

export { Copy };
