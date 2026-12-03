import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Mail, Check } from "lucide-react";
import { classNames } from "@hubside/ui";

import styles from "./ShareSendOptions.module.css";

type Props = {
  shareUrl: string;
  /** One-line description prepended to the link in the email body/WhatsApp
   * message, and used as the email subject/tweet text — e.g. "Sarah &
   * Tom's wedding album". */
  shareText: string;
};

// None of lucide-react's icon set includes brand logos (WhatsApp/Facebook/
// Instagram/X/Messenger) — it's a generic icon set by design (WhatsApp
// used to just borrow lucide's generic MessageCircle bubble here, which
// reads as "chat", not specifically WhatsApp) — so these five are
// hand-drawn, simplified renditions instead. Rendered via currentColor
// (like lucide's own icons), sitting on the same plain white/bordered
// circle as Email — see .channelIcon in the CSS — with just the glyph
// itself tinted per brand, not the whole card.
const WhatsAppIcon = () => (
  <svg width={20} height={20} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <path d="M12 2C6.48 2 2 6.48 2 12c0 1.85.5 3.58 1.35 5.08L2 22l5.09-1.34A9.94 9.94 0 0 0 12 22c5.52 0 10-4.48 10-10S17.52 2 12 2zm5.2 14.15c-.22.62-1.28 1.18-1.77 1.24-.45.06-.98.09-1.58-.1-.36-.11-.83-.27-1.43-.53-2.52-1.09-4.16-3.62-4.29-3.79-.13-.17-1.03-1.36-1.03-2.6 0-1.23.65-1.84.88-2.09.23-.25.5-.31.67-.31.17 0 .33 0 .48.01.15.01.36-.06.56.43.21.5.71 1.73.77 1.85.06.13.1.28.02.45-.08.17-.13.28-.25.43-.13.15-.27.34-.39.46-.13.13-.26.27-.11.53.15.26.68 1.12 1.46 1.82 1 .89 1.85 1.17 2.11 1.3.26.13.41.11.56-.07.15-.17.65-.76.83-1.02.17-.26.35-.21.58-.13.24.09 1.5.71 1.76.84.26.13.43.19.5.3.06.13.06.7-.16 1.32z" />
  </svg>
);

const FacebookIcon = () => (
  <svg width={21} height={21} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <path d="M22 12.06C22 6.5 17.52 2 12 2S2 6.5 2 12.06C2 17.08 5.66 21.23 10.44 22v-7.03H7.9v-2.91h2.54V9.85c0-2.5 1.49-3.89 3.77-3.89 1.09 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56v1.88h2.78l-.45 2.91h-2.33V22C18.34 21.23 22 17.08 22 12.06z" />
  </svg>
);

const InstagramIcon = () => (
  <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
  </svg>
);

const XIcon = () => (
  <svg width={18} height={18} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <path d="M18.9 2h3.1l-7.6 8.7L23 22h-6.9l-5.4-6.9L4.4 22H1.2l8.1-9.3L1 2h7.1l4.9 6.3L18.9 2zm-1.2 18h1.7L7.3 4H5.5l12.2 16z" />
  </svg>
);

const MessengerIcon = () => (
  <svg width={20} height={20} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <path d="M12 2C6.48 2 2 6.15 2 11.5c0 3.06 1.47 5.79 3.77 7.57V22l3.44-1.89c.92.25 1.9.39 2.79.39 5.52 0 10-4.15 10-9.5S17.52 2 12 2zm1.02 12.8-2.55-2.72-4.98 2.72 5.48-5.82 2.61 2.72 4.9-2.72-5.46 5.82z" />
  </svg>
);

// Send-via-… the way a native OS share sheet offers them — no backend send
// involved, and no "type the recipient first" step: each button opens the
// target app/site directly with the message pre-filled (where the
// platform allows it), letting the user pick who to send it to from
// within that app itself, same as a native share sheet would. Shared
// across ShareAlbumModal/ShareBookModal/ShareOrderModal instead of
// tripling this markup.
export const ShareSendOptions = ({ shareUrl, shareText }: Props) => {
  const { t } = useTranslation(["common"]);
  // Instagram has no share-intent URL at all (no equivalent of Facebook's
  // sharer.php or X's intent/tweet, and no pre-filled-text parameter DMs
  // accept either), so its own button copies the message instead of
  // "sending" anything, then opens straight to Instagram's own DM inbox
  // (handleInstagram below) for the user to pick a chat and paste it
  // themselves. This is purely local UI feedback for that copy, unrelated
  // to the modal's own main-link Copy button.
  const [instagramCopied, setInstagramCopied] = useState(false);

  const handleEmail = () => {
    const body = `${shareText}\n\n${shareUrl}`;
    // No recipient — a blank `mailto:` "to" is valid and just opens the
    // default mail client with subject/body pre-filled, "to" left for the
    // user to fill in themselves (or pick from their own contacts).
    window.location.href = `mailto:?subject=${encodeURIComponent(shareText)}&body=${encodeURIComponent(body)}`;
  };

  const handleWhatsApp = () => {
    // api.whatsapp.com/send (unlike wa.me, which needs a phone number)
    // works with no recipient at all — opens WhatsApp Web on desktop, or
    // hands off to the installed app on mobile via its own deep-link
    // redirect, either way landing on WhatsApp's own contact/chat picker
    // with the message pre-filled instead of a specific chat.
    const text = `${shareText}\n${shareUrl}`;
    window.open(
      `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`,
      "_blank",
      "noopener,noreferrer",
    );
  };

  const handleFacebook = () => {
    // Facebook's own public share dialog — no app registration needed,
    // unlike Messenger's (see handleMessenger below). Doesn't accept a
    // pre-filled caption any more (Facebook dropped the `quote` param from
    // general use some years back) — just the link, same as tapping
    // "Share" under a post and picking Facebook.
    window.open(
      `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`,
      "_blank",
      "noopener,noreferrer",
    );
  };

  const handleX = () => {
    window.open(
      `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(shareUrl)}`,
      "_blank",
      "noopener,noreferrer",
    );
  };

  const handleMessenger = () => {
    // Facebook's own web "send to Messenger" dialog (dialog/send) requires
    // a registered Facebook App ID, which this app doesn't have — this
    // deep-link scheme is the one Messenger affordance that works without
    // one, handing off straight to the installed app with the link
    // pre-filled. Mobile (with Messenger installed) only — there's no
    // desktop-web fallback that doesn't need an App ID, so this is simply
    // a no-op there, same as tapping a link with no registered handler.
    window.location.href = `fb-messenger://share/?link=${encodeURIComponent(shareUrl)}`;
  };

  const handleInstagram = () => {
    // instagram://direct (tried first) only ever launched the app to
    // whatever screen it was already on — not actually a deep link into
    // its DM/share flow the way this button needs. instagram://sharesheet
    // is the real one: it opens Instagram's own native share sheet (same
    // one a "Share" button inside another app hands off to) with the text
    // pre-filled, and *that* sheet is what lets the user pick Direct
    // Message, a Story, ... — genuinely different from, and more capable
    // than, both instagram://direct and the plain
    // https://www.instagram.com/direct/inbox/ web URL: unlike wa.me for
    // WhatsApp, Instagram's web domain has no universal-link handoff into
    // the app for any of this, and unlike direct/sharesheet is the one
    // Instagram scheme that actually accepts a text param at all.
    //
    // No custom scheme survives with no fallback though — unlike a plain
    // https:// URL, a browser can't fall back to a website on its own when
    // nothing has registered to handle instagram://, so this arms a timed
    // fallback to the web inbox itself: if the app deep link actually
    // worked, the OS backgrounds this tab switching to it, firing
    // visibilitychange, which cancels the fallback before it ever fires;
    // if nothing handled it (app not installed, or a desktop browser),
    // the tab never loses visibility and the fallback opens the website
    // instead after a beat.
    const FALLBACK_DELAY_MS = 1200;
    const fallbackUrl = "https://www.instagram.com/direct/inbox/";
    const fallbackTimer = setTimeout(() => {
      window.open(fallbackUrl, "_blank", "noopener,noreferrer");
    }, FALLBACK_DELAY_MS);
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) clearTimeout(fallbackTimer);
      },
      { once: true },
    );
    const text = `${shareText}\n${shareUrl}`;
    window.location.href = `instagram://sharesheet?text=${encodeURIComponent(text)}`;

    // Belt and suspenders — copies the same text in case a given Instagram
    // version doesn't actually carry the text= param through to wherever
    // the user picks in the share sheet.
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setInstagramCopied(true);
        setTimeout(() => setInstagramCopied(false), 2000);
      })
      .catch(() => {
        // No feedback shown — the app/website above still opens either way.
      });
  };

  return (
    <div className={styles.root}>
      <span className={styles.label}>{t("share_send.label", "Send link via")}</span>
      <div className={styles.channelRow}>
        <button type="button" className={styles.channelBtn} onClick={handleEmail}>
          <span className={styles.channelIcon}>
            <Mail size={16} strokeWidth={2.2} />
          </span>
          {t("share_send.email", "Email")}
        </button>
        <button type="button" className={styles.channelBtn} onClick={handleWhatsApp}>
          <span className={classNames(styles.channelIcon, styles.channelIcon_whatsapp)}>
            <WhatsAppIcon />
          </span>
          {t("share_send.whatsapp", "WhatsApp")}
        </button>
        <button type="button" className={styles.channelBtn} onClick={handleMessenger}>
          <span className={classNames(styles.channelIcon, styles.channelIcon_messenger)}>
            <MessengerIcon />
          </span>
          {t("share_send.messenger", "Messenger")}
        </button>
        <button type="button" className={styles.channelBtn} onClick={handleFacebook}>
          <span className={classNames(styles.channelIcon, styles.channelIcon_facebook)}>
            <FacebookIcon />
          </span>
          {t("share_send.facebook", "Facebook")}
        </button>
        <button type="button" className={styles.channelBtn} onClick={handleInstagram}>
          <span className={classNames(styles.channelIcon, styles.channelIcon_instagram)}>
            {instagramCopied ? <Check size={16} strokeWidth={2.5} /> : <InstagramIcon />}
          </span>
          {instagramCopied
            ? t("share_send.copied", "Copied!")
            : t("share_send.instagram", "Instagram")}
        </button>
        <button type="button" className={styles.channelBtn} onClick={handleX}>
          {/* No channelIcon_x modifier — X's own mark is just black/white,
              which is already this card's own default ink-on-white look. */}
          <span className={styles.channelIcon}>
            <XIcon />
          </span>
          {t("share_send.x", "X")}
        </button>
      </div>
    </div>
  );
};
