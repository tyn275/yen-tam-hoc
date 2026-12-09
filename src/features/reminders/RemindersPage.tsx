import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { InlineAlert } from "../../components/InlineAlert";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../../components/StateView";
import { useToast } from "../../components/Toast";
import { useI18n } from "../../lib/i18n";
import {
  formatDateTimeSmart,
  formatIsoDate,
  formatTodayHeading,
  formatWeekdayShort,
} from "../../lib/i18n/format";
import {
  computeClientNextReminder,
  deleteReminderRule,
  listRelevantOccurrences,
  listReminderRules,
  refreshMyOccurrences,
  type ReminderOccurrence,
  type ReminderRule,
} from "./reminders";

// Giữ bản chụp gần nhất trong bộ nhớ theo userId để chuyển tab hiển thị ngay không phải chờ màn hình tải.
let lastReminders: {
  userId: string;
  rules: ReminderRule[];
  dueOccurrences: ReminderOccurrence[];
  upcomingOccurrences: ReminderOccurrence[];
} | null = null;

export function RemindersPage({
  userId,
  showPeaceBanner,
  onOpenCreate,
  onOpenEdit,
  onOpenConfirm,
}: {
  userId: string;
  showPeaceBanner?: boolean;
  onOpenCreate: () => void;
  onOpenEdit: (rule: ReminderRule) => void;
  onOpenConfirm: (occurrenceId: string) => void;
}) {
  const { dict, language } = useI18n();
  const { showToast } = useToast();
  const cached = lastReminders?.userId === userId ? lastReminders : null;
  const [rules, setRules] = useState<ReminderRule[]>(() => cached?.rules ?? []);
  const [dueOccurrences, setDueOccurrences] = useState<ReminderOccurrence[]>(
    () => cached?.dueOccurrences ?? [],
  );
  const [upcomingOccurrences, setUpcomingOccurrences] = useState<
    ReminderOccurrence[]
  >(() => cached?.upcomingOccurrences ?? []);
  const [loading, setLoading] = useState(() => !cached);
  const [error, setError] = useState("");
  const [deletingRule, setDeletingRule] = useState<ReminderRule | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const unknownErrorRef = useRef(dict.auth.notices.unknown);
  unknownErrorRef.current = dict.auth.notices.unknown;

  const loadData = useCallback(async () => {
    const hasCache = lastReminders?.userId === userId;
    if (!hasCache) setLoading(true);
    setError("");
    try {
      const [loadedRules, initialOcc] = await Promise.all([
        listReminderRules(userId),
        listRelevantOccurrences(userId),
        refreshMyOccurrences().catch(() => undefined),
      ]);
      let occ = initialOcc;
      // Nếu vừa chưa có lượt sắp tới cho lịch đang bật, đọc lại nhanh một lần sau khi refreshMyOccurrences hoàn tất.
      if (
        occ.upcomingOccurrences.length === 0 &&
        loadedRules.some((rule) => rule.enabled)
      ) {
        occ = await listRelevantOccurrences(userId);
      }
      lastReminders = {
        userId,
        rules: loadedRules,
        dueOccurrences: occ.dueOccurrences,
        upcomingOccurrences: occ.upcomingOccurrences,
      };
      setRules(loadedRules);
      setDueOccurrences(occ.dueOccurrences);
      setUpcomingOccurrences(occ.upcomingOccurrences);
    } catch (err) {
      if (!hasCache) {
        setError(err instanceof Error ? err.message : unknownErrorRef.current);
      }
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function formatRuleSummary(rule: ReminderRule) {
    const timeText = rule.remind_at.slice(0, 5);
    const repeatText =
      rule.repeat_mode === "daily"
        ? dict.reminders.daily
        : rule.weekdays.map((day) => formatWeekdayShort(day, dict)).join(" · ");
    return `${timeText} · ${(rule.channels ?? [rule.channel]).join(" · ")} (${repeatText})`;
  }

  async function handleConfirmDelete() {
    if (!deletingRule || deleteBusy) return;
    setDeleteBusy(true);
    try {
      await deleteReminderRule(deletingRule.id);
      setDeletingRule(null);
      showToast(dict.reminders.deleteSuccess);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : dict.auth.notices.unknown);
    } finally {
      setDeleteBusy(false);
    }
  }

  const endedRules = rules.filter(rule => rule.study_weeks && rule.ends_on && Date.parse(rule.ends_on + 'T' + rule.remind_at.slice(0,5) + ':00+07:00') <= Date.now())
  const activeRules = rules.filter(rule => !endedRules.includes(rule))
  const renderRule = (rule: ReminderRule) => (
                  <div className="rule-item grouped-rule" key={rule.id}>
                    <div className="rule-meta">
                      <div className="row-between">
                        <strong className="rule-time">
                          {rule.remind_at.slice(0, 5)}
                        </strong>
                        <small>
                          {rule.repeat_mode === "daily"
                            ? dict.reminders.daily
                            : rule.weekdays
                                .map((day) => formatWeekdayShort(day, dict))
                                .join(" · ")}
                        </small>
                      </div>
                      {rule.content && <p>{rule.content}</p>}
                      <div className="row-wrap">
                        {(rule.channels ?? [rule.channel]).map((name) => (
                          <span className="tag tag-blue" key={name}>
                            {name}
                          </span>
                        ))}
                      </div>
                      {rule.starts_on && (
                        <small>
                          {formatIsoDate(rule.starts_on, language)}
                          {rule.ends_on &&
                            ` – ${formatIsoDate(rule.ends_on, language)}`}
                        </small>
                      )}
                    </div>
                    <div className="rule-actions">
                      <Button
                        variant="secondary"
                        className="btn-compact"
                        onClick={() => onOpenEdit(rule)}
                      >
                        {dict.app.edit}
                      </Button>
                      <Button
                        variant="danger"
                        className="btn-compact"
                        onClick={() => setDeletingRule(rule)}
                      >
                        {dict.app.delete}
                      </Button>
                    </div>
                  </div>
  );

  const nextFromDb = upcomingOccurrences[0];
  const nextFallback = !nextFromDb ? computeClientNextReminder(rules) : null;
  const nextDisplay = nextFromDb
    ? `${formatDateTimeSmart(nextFromDb.scheduled_at, language, dict)} · ${(nextFromDb.channels ?? [nextFromDb.channel]).join(" · ")}`
    : nextFallback
      ? `${formatDateTimeSmart(nextFallback.scheduledAt, language, dict)} · ${nextFallback.channel}`
      : dict.reminders.noUpcoming;

  return (
    <div className="stack">
      <div>
        <div className="page-header">
          <h1>{dict.reminders.todayTitle}</h1>
          <Button
            variant="primary"
            className="btn-compact"
            onClick={onOpenCreate}
          >
            ＋ {dict.reminders.addButton}
          </Button>
        </div>
        <p className="page-subtitle">{formatTodayHeading(language, dict)}</p>
      </div>

      {showPeaceBanner && (
        <InlineAlert tone="success">
          {dict.reminders.confirmedPeaceBanner(nextDisplay)}
        </InlineAlert>
      )}

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : (
        <>
          {dueOccurrences.length > 0 && (
            <Card tone="success" className="stack">
              <h2>⏰ {dict.reminders.dueListTitle}</h2>
              {dueOccurrences.map((occ) => (
                <div className="row-between" key={occ.id}>
                  <div className="rule-meta">
                    <strong>
                      {(occ.channels ?? [occ.channel]).join(" · ")}
                    </strong>
                    {occ.content && <p>{occ.content}</p>}
                    <p>
                      {formatDateTimeSmart(occ.scheduled_at, language, dict)}
                    </p>
                  </div>
                  <Button
                    variant="success"
                    className="btn-compact"
                    onClick={() => onOpenConfirm(occ.id)}
                  >
                    {dict.reminders.openConfirm}
                  </Button>
                </div>
              ))}
            </Card>
          )}

          <Card className="stack-sm">
            <h2>{dict.reminders.nextReminderTitle}</h2>
            <div className="highlight-value">{nextDisplay}</div>
            {nextFromDb?.content && <p>{nextFromDb.content}</p>}
          </Card>

          {activeRules.length === 0 ? (
            <EmptyState icon="⏰" message={dict.reminders.emptyRules} />
          ) : (
            <Card className="stack-sm">
              <h2>{dict.reminders.savedListTitle}</h2>
              <div>
                {activeRules.map(renderRule)}
              </div>
            </Card>
          )}
          {endedRules.length > 0 && <Card><details><summary>{dict.reminders.endedSchedules} ({endedRules.length})</summary>{endedRules.map(renderRule)}</details></Card>}
        </>
      )}

      <ConfirmDialog
        open={Boolean(deletingRule)}
        title={dict.reminders.deleteDialogTitle}
        description={
          deletingRule
            ? dict.reminders.deleteDialogBody(formatRuleSummary(deletingRule))
            : ""
        }
        busy={deleteBusy}
        onCancel={() => setDeletingRule(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
