import { useEffect, useState } from 'react'
import { Card } from '../../components/Card'
import { ProgressBar } from '../../components/ProgressBar'
import { ErrorState, LoadingState } from '../../components/StateView'
import { useI18n } from '../../lib/i18n'
import {
  XP_PER_LEVEL,
  fetchProgressSnapshot,
  type BadgeProgress,
  type ProgressSnapshot,
} from './progress'

function BadgeRow({
  icon,
  title,
  condition,
  unitText,
  badge,
  earnedLabel,
  lockedLabel,
}: {
  icon: string
  title: string
  condition: string
  unitText: string
  badge: BadgeProgress
  earnedLabel: string
  lockedLabel: string
}) {
  return (
    <div className={`badge-item ${badge.earned ? '' : 'is-locked'}`}>
      <div className={`badge-icon ${badge.earned ? 'is-earned' : ''}`} aria-hidden="true">
        {badge.earned ? icon : '🔒'}
      </div>
      <div className="badge-body">
        <strong className="badge-title">{title}</strong>
        <p style={{ fontSize: '0.82rem' }}>{condition}</p>
        <ProgressBar value={badge.current} max={badge.target} compact label={title} />
        <div className="badge-footer">
          <small>{unitText}</small>
          <span className={`tag ${badge.earned ? 'tag-green' : 'tag-neutral'}`}>
            {badge.earned ? `✔ ${earnedLabel}` : lockedLabel}
          </span>
        </div>
      </div>
    </div>
  )
}

// Chỉ giữ kết quả gần nhất trong bộ nhớ, gắn với tài khoản đã tải.
let lastProgress: { userId: string; data: ProgressSnapshot } | null = null

export function ProgressPage({ userId }: { userId: string }) {
  const { dict } = useI18n()
  const [result, setResult] = useState(() => lastProgress)
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)
  const snapshot = result?.userId === userId ? result.data : null

  useEffect(() => {
    let active = true
    setFailed(false)
    fetchProgressSnapshot(userId).then(data => {
      if (!active) return
      lastProgress = { userId, data }
      setResult(lastProgress)
    }).catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [userId, attempt])

  const retry = () => { setFailed(false); setAttempt(value => value + 1) }
  const errorNotice = failed && <ErrorState message={dict.auth.notices.unknown} onRetry={retry} />
  if (!snapshot) {
    return <div className="stack">
      <h1>{dict.progress.pageTitle}</h1>
      {errorNotice || <LoadingState />}
    </div>
  }

  const maxWeeklyXp = Math.max(
    XP_PER_LEVEL,
    ...snapshot.weeklyHistory.map(bucket => bucket.xp),
  )

  return (
    <div className="stack">
      <h1>{dict.progress.pageTitle}</h1>

      {errorNotice}
      <Card className="stack-sm">
        <h2>{dict.progress.thisWeekSection}</h2>
        <div className="xp-headline">
          <span className="xp-number">{snapshot.currentWeekXp} EXP</span>
          <span className="level-pill">
            {dict.progress.levelLabel(snapshot.currentWeekLevel)}
          </span>
        </div>
        <ProgressBar
          value={snapshot.xpInCurrentLevel}
          max={XP_PER_LEVEL}
          label={dict.progress.thisWeekSection}
        />
        <p style={{ fontSize: '0.83rem' }}>
          {dict.progress.nextLevelHint(
            snapshot.currentWeekLevel + 1,
            snapshot.xpNeededForNextLevel,
          )}
        </p>
      </Card>

      <Card className="stack-sm">
        <h2>{dict.progress.weeklyHistorySection}</h2>
        <div className="weekly-chart">
          {snapshot.weeklyHistory.map(bucket => {
            const isCurrent = bucket.weeksAgo === 0
            const barHeightPx = Math.max(8, Math.round((bucket.xp / maxWeeklyXp) * 92))
            const label = isCurrent
              ? dict.progress.thisWeekShort
              : dict.progress.weeksAgoShort(bucket.weeksAgo)

            return (
              <div
                key={bucket.weekStartMs}
                className={`chart-col ${isCurrent ? 'is-current' : ''}`}
              >
                <span className="chart-col-xp">{bucket.xp}</span>
                <div className="chart-bar" style={{ height: `${barHeightPx}px` }} />
                <span className="chart-col-level">
                  {dict.progress.levelLabel(bucket.level)}
                </span>
                <span>{label}</span>
              </div>
            )
          })}
        </div>
      </Card>

      <Card className="stack-sm">
        <h2>{dict.progress.badgesSection}</h2>
        <div>
          <BadgeRow
            icon="🔥"
            title={dict.progress.streakBadgeTitle}
            condition={dict.progress.streakBadgeCondition}
            unitText={dict.progress.streakUnit(
              snapshot.badges.streak7.current,
              snapshot.badges.streak7.target,
            )}
            badge={snapshot.badges.streak7}
            earnedLabel={dict.progress.badgeEarned}
            lockedLabel={dict.progress.badgeLocked}
          />
          <BadgeRow
            icon="🏅"
            title={dict.progress.earlyBadgeTitle}
            condition={dict.progress.earlyBadgeCondition}
            unitText={dict.progress.earlyUnit(
              snapshot.badges.early5.current,
              snapshot.badges.early5.target,
            )}
            badge={snapshot.badges.early5}
            earnedLabel={dict.progress.badgeEarned}
            lockedLabel={dict.progress.badgeLocked}
          />
        </div>
      </Card>
    </div>
  )
}
