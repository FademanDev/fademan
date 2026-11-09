"use client";
/** Shared empty state (DESIGN_SYSTEM §3.16): mascot + display title + body text + optional action. Never shows sample numbers. */
import { Mascot } from "@/components/mascot/Mascot";
import { POSES } from "@/components/mascot/poses";
import type { MascotPose } from "@/types/domain";

export function EmptyState({ pose = "waiting", title, text, action }: { pose?: MascotPose; title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="empty">
      <Mascot pose={pose} alt={POSES[pose].alt} size="empty" anim="rock" live={false} className="empty-art" />
      <b>{title}</b>
      <p>{text}</p>
      {action}
    </div>
  );
}
