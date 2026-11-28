import { useEffect, useState } from 'react';
import { Crown } from 'lucide-react';
import { getCloudAccountSessionState, subscribeCloudAccountSession, type CloudProStatus } from '../services/workbench/cloudAccountSessionStore';

function formatProExpiry(endsAt?: string | null): string {
  if (!endsAt) return '';
  const date = new Date(endsAt);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString('zh-CN') : '';
}

/**
 * 标题栏 Pro 会员徽标：登录且 Pro 生效时常驻显示，点击直达 设置 → 账号 查看权益详情。
 * 未登录或非 Pro 不渲染；状态来自全局账号会话源（cloudAccountSessionStore），不另建副本。
 */
export default function ProTitleBarBadge({ onOpen, isDarkMode }: { onOpen: () => void; isDarkMode: boolean }) {
  const [pro, setPro] = useState<CloudProStatus | null | undefined>(getCloudAccountSessionState().pro);

  useEffect(() => subscribeCloudAccountSession(() => setPro(getCloudAccountSessionState().pro)), []);

  if (!pro) return null;
  const perpetual = pro.tier === 'perpetual';
  const expiry = formatProExpiry(pro.endsAt);
  return (
    <button
      type="button"
      onClick={event => { event.stopPropagation(); onOpen(); }}
      onDoubleClick={event => event.stopPropagation()}
      aria-label={perpetual ? 'Pro 会员（永久买断），点击打开账号设置查看权益' : `Pro 会员，${expiry}到期，点击打开账号设置查看权益`}
      title={perpetual
        ? 'Pro 会员 · 永久买断\n生效期内可使用全部收费模块，点击查看账号与权益'
        : `Pro 会员 · ${expiry}到期\n生效期内可使用全部收费模块，点击查看账号与权益`}
      className={`window-no-drag flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold leading-4 border transition-all duration-150 backdrop-blur-sm ${
        isDarkMode
          ? 'bg-amber-400/10 text-amber-300 border-amber-400/30 hover:bg-amber-400/20 hover:border-amber-400/60 shadow-[0_0_10px_rgba(245,158,11,0.2)]'
          : 'bg-amber-500/10 text-amber-700 border-amber-500/30 hover:bg-amber-500/20 hover:border-amber-500/60 shadow-[0_0_8px_rgba(245,158,11,0.15)]'
      }`}
    >
      <Crown className="h-3 w-3" aria-hidden="true" />
      {perpetual ? 'Pro' : `Pro·${expiry}`}
    </button>
  );
}
