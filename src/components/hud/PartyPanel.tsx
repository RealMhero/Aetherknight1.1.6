import React from 'react';
import { Check, Crown, LogOut, Shield, Swords, UserMinus, Users, X } from 'lucide-react';
import type { PartyState, PendingInvite, RemotePlayerSummary } from '../../shared/multiplayer';

export interface PartyPanelProps {
  party: PartyState | null;
  selfName: string;
  pendingInvites: PendingInvite[];
  socialToast: { id: number; ok: boolean; text: string } | null;
  onSelectMember: (playerId: string, playerName: string) => void;
  onLeaveParty: () => void;
  onKickMember: (targetId: string) => void;
  onDisbandParty: () => void;
  onRespondInvite: (inviteId: string, accept: boolean) => void;
  onlinePlayers: RemotePlayerSummary[];
}

export const PartyPanel: React.FC<PartyPanelProps> = React.memo(
  ({
    party,
    selfName,
    pendingInvites,
    socialToast,
    onSelectMember,
    onLeaveParty,
    onKickMember,
    onDisbandParty,
    onRespondInvite,
    onlinePlayers,
  }) => {
    const selfLeader = Boolean(
      party &&
        party.members.some((m) => m.name === selfName && m.isLeader),
    );

    return (
      <>
        {/* Social Action Toast */}
        {socialToast && (
          <div
            role="status"
            aria-live="polite"
            className={`pointer-events-none fixed left-1/2 top-[clamp(86px,15dvh,128px)] z-[65] max-w-[min(92vw,460px)] -translate-x-1/2 rounded-lg border px-4 py-2 text-center text-xs font-extrabold shadow-[0_12px_28px_rgba(0,0,0,0.85)] ${
              socialToast.ok
                ? 'border-emerald-300/80 bg-emerald-950/95 text-emerald-100'
                : 'border-rose-400/85 bg-rose-950/95 text-rose-100'
            }`}
          >
            {socialToast.text}
          </div>
        )}

        {/* Pending Party / Guild / PVP Invite Cards */}
        {pendingInvites.length > 0 && (
          <div
            className="pointer-events-auto fixed left-1/2 top-[clamp(112px,20dvh,158px)] z-[62] flex w-[min(92vw,340px)] -translate-x-1/2 flex-col gap-2"
            onPointerDown={(e) => e.stopPropagation()}
          >
            {pendingInvites.map((inv) => {
              const title =
                inv.kind === 'pvp'
                  ? 'คำท้าดวล PVP'
                  : inv.kind === 'guild'
                    ? 'คำเชิญเข้ากิลด์'
                    : 'คำเชิญเข้าปาร์ตี้';
              const accent =
                inv.kind === 'pvp'
                  ? 'border-rose-400/85 bg-stone-950/96'
                  : inv.kind === 'guild'
                    ? 'border-amber-400/85 bg-stone-950/96'
                    : 'border-sky-400/85 bg-stone-950/96';
              return (
                <div
                  key={inv.id}
                  className={`rounded-xl border-2 px-3 py-2.5 text-xs text-amber-100 shadow-[0_14px_32px_rgba(0,0,0,0.9)] ${accent}`}
                >
                  <div className="flex items-center gap-1.5 font-display text-xs font-black text-amber-200">
                    {inv.kind === 'pvp' ? (
                      <Swords className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                    ) : inv.kind === 'guild' ? (
                      <Crown className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                    ) : (
                      <Users className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                    )}
                    <span>{title}</span>
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-amber-100/90">
                    <strong className="text-amber-300">
                      {inv.fromName} (Lv.{inv.fromLevel})
                    </strong>{' '}
                    {inv.kind === 'pvp'
                      ? 'ท้าคุณประลอง PVP 1v1 (หากกดยืนยัน จะนับถอยหลัง 3 วินาทีเพื่อเตรียมตัวก่อนเริ่มสู้)'
                      : inv.kind === 'guild'
                        ? `เชิญคุณเข้าร่วมกิลด์ "${inv.guildName ?? ''}"`
                        : 'เชิญคุณเข้าร่วมปาร์ตี้'}
                  </p>
                  <div className="mt-2 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => onRespondInvite(inv.id, true)}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/75 bg-emerald-900/80 px-3 py-1 text-[11px] font-extrabold text-emerald-100 hover:bg-emerald-800"
                    >
                      <Check className="h-3 w-3" aria-hidden="true" />
                      <span>{inv.kind === 'pvp' ? 'ยืนยันประลอง' : 'ตอบรับ'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRespondInvite(inv.id, false)}
                      className="inline-flex items-center gap-1 rounded-lg border border-stone-500/70 bg-stone-900/90 px-3 py-1 text-[11px] font-bold text-stone-200 hover:bg-stone-800"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                      <span>ปฏิเสธ</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Party Members Side Panel UI (displayed cleanly below top-left status area) */}
        {party && party.members.length > 0 && (
          <div
            className="pointer-events-auto mt-1 flex w-full flex-col gap-1 rounded-lg border border-sky-400/45 bg-stone-950/88 p-2 text-amber-100 shadow-[0_6px_18px_rgba(0,0,0,0.75)] portrait:max-w-[248px] landscape:max-w-[292px]"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-1.5 border-b border-sky-400/25 pb-1">
              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-sky-200">
                <Shield className="h-3 w-3 text-sky-300" aria-hidden="true" />
                <span>ปาร์ตี้ ({party.members.length})</span>
              </span>
              <div className="flex items-center gap-1">
                {selfLeader && (
                  <button
                    type="button"
                    onClick={onDisbandParty}
                    title="ยุบปาร์ตี้"
                    className="rounded border border-rose-400/50 bg-rose-950/75 px-1.5 py-[1px] text-[9px] font-bold text-rose-200 hover:bg-rose-900/80"
                  >
                    ยุบ
                  </button>
                )}
                <button
                  type="button"
                  onClick={onLeaveParty}
                  title="ออกจากปาร์ตี้"
                  className="inline-flex items-center gap-0.5 rounded border border-amber-400/45 bg-stone-900/90 px-1.5 py-[1px] text-[9px] font-bold text-amber-200 hover:bg-stone-800"
                >
                  <LogOut className="h-2.5 w-2.5" aria-hidden="true" />
                  <span>ออก</span>
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              {party.members.map((m) => {
                const live = onlinePlayers.find((p) => p.id === m.id);
                const hp = live ? live.hp : m.hp;
                const maxHp = Math.max(1, live ? live.maxHp : m.maxHp);
                const pct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
                const isSelf = m.name === selfName;
                return (
                  <div
                    key={m.id}
                    className="flex flex-col gap-0.5 rounded border border-stone-700/70 bg-stone-900/75 px-1.5 py-1"
                  >
                    <div className="flex items-center justify-between gap-1 text-[9.5px] font-bold">
                      <button
                        type="button"
                        disabled={isSelf}
                        onClick={() => !isSelf && onSelectMember(m.id, m.name)}
                        className={`flex min-w-0 items-center gap-1 truncate text-left ${
                          isSelf ? 'text-emerald-200' : 'text-amber-100 hover:text-sky-200'
                        }`}
                      >
                        {m.isLeader && (
                          <Crown className="h-2.5 w-2.5 shrink-0 text-amber-300" aria-hidden="true" />
                        )}
                        <span className="truncate">
                          {m.name} Lv.{live?.level ?? m.level}
                        </span>
                      </button>
                      <div className="flex shrink-0 items-center gap-1">
                        <span className="text-[8.5px] tabular-nums text-amber-200/85">
                          {Math.round(hp)}/{Math.round(maxHp)}
                        </span>
                        {selfLeader && !isSelf && (
                          <button
                            type="button"
                            onClick={() => onKickMember(m.id)}
                            title={`เตะ ${m.name} ออกจากปาร์ตี้`}
                            aria-label={`เตะ ${m.name}`}
                            className="rounded p-0.5 text-rose-300/80 hover:bg-rose-500/20 hover:text-rose-200"
                          >
                            <UserMinus className="h-2.5 w-2.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/80">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-lime-300 transition-[width] duration-150"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </>
    );
  },
);
