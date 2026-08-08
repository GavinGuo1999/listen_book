import {
  Clock3,
  Database,
  FileWarning,
  HardDrive,
  Loader2,
  Trash2
} from "lucide-react";
import { useState } from "react";

import type { useAdminCache } from "../../hooks/useAdminCache";
import { formatDateTime } from "../../review";

type Props = { controller: ReturnType<typeof useAdminCache> };
type PendingAction =
  | { type: "expired" }
  | { type: "book"; bookId: string; title: string };

export function AdminCachePanel({ controller }: Props) {
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const { isLoading, status } = controller;

  if (isLoading && !status) {
    return (
      <div className="empty-state large">
        <Loader2 className="spin" />
        <span>正在统计音频缓存</span>
      </div>
    );
  }
  if (!status) return <p className="review-queue-empty">暂时无法读取音频缓存。</p>;

  async function confirmCleanup() {
    if (!pendingAction) return;
    if (pendingAction.type === "expired") {
      await controller.cleanupExpired();
    } else {
      await controller.clearBook(pendingAction.bookId);
    }
    setPendingAction(null);
  }

  return (
    <div className="admin-view" data-testid="admin-cache-panel">
      <div className="cache-summary-grid">
        <CacheMetric
          icon={HardDrive}
          label="缓存容量"
          value={formatBytes(status.total_size_bytes)}
        />
        <CacheMetric
          icon={Database}
          label="音频记录"
          value={String(status.asset_count)}
        />
        <CacheMetric
          icon={FileWarning}
          label="缺失文件"
          value={String(status.missing_file_count)}
        />
        <CacheMetric
          icon={FileWarning}
          label="孤立文件"
          value={String(status.orphan_file_count)}
        />
      </div>

      <section className="admin-section">
        <div className="admin-section-heading">
          <div>
            <p className="eyebrow">自动维护</p>
            <h3>{status.retention_days} 天未使用的缓存</h3>
          </div>
          <button
            className="select-page-button"
            data-testid="cleanup-expired-audio"
            disabled={controller.isCleaningExpired}
            onClick={() => setPendingAction({ type: "expired" })}
            type="button"
          >
            {controller.isCleaningExpired ? (
              <Loader2 className="spin" size={16} />
            ) : (
              <Clock3 size={16} />
            )}
            <span>清理过期缓存</span>
          </button>
        </div>
        {controller.lastCleanup ? (
          <div className="cache-cleanup-result" role="status">
            已释放 {formatBytes(controller.lastCleanup.reclaimed_bytes)}，删除{" "}
            {controller.lastCleanup.removed_files} 个文件
          </div>
        ) : null}
      </section>

      <section className="admin-section">
        <div className="admin-section-heading">
          <div>
            <p className="eyebrow">按书统计</p>
            <h3>书籍音频缓存</h3>
          </div>
          <span>{status.books.length}</span>
        </div>
        {status.books.length === 0 ? (
          <p className="review-queue-empty">当前没有已生成的书籍音频。</p>
        ) : (
          <div className="cache-book-list">
            {status.books.map((book) => (
              <article className="cache-book-row" key={book.book_id}>
                <div>
                  <strong>{book.title}</strong>
                  <span>
                    {book.file_count} 个文件 · {formatBytes(book.size_bytes)}
                    {book.last_accessed_at
                      ? ` · 最近使用 ${formatDateTime(book.last_accessed_at)}`
                      : ""}
                  </span>
                </div>
                <button
                  aria-label={`清理 ${book.title} 的音频缓存`}
                  disabled={controller.actionBookId === book.book_id}
                  onClick={() =>
                    setPendingAction({
                      type: "book",
                      bookId: book.book_id,
                      title: book.title
                    })
                  }
                  title="清理这本书的音频缓存"
                  type="button"
                >
                  {controller.actionBookId === book.book_id ? (
                    <Loader2 className="spin" size={16} />
                  ) : (
                    <Trash2 size={16} />
                  )}
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      {pendingAction ? (
        <div className="modal-backdrop" role="presentation">
          <section
            aria-labelledby="cache-cleanup-title"
            aria-modal="true"
            className="confirm-dialog"
            data-testid="cache-cleanup-dialog"
            role="dialog"
          >
            <div>
              <p className="eyebrow">缓存维护</p>
              <h2 id="cache-cleanup-title">
                {pendingAction.type === "expired"
                  ? "确定清理过期音频？"
                  : `确定清理《${pendingAction.title}》的音频？`}
              </h2>
            </div>
            <p className="confirm-copy">
              只删除可重新生成的音频缓存，不会删除书籍、正文或阅读进度。
            </p>
            <div className="confirm-actions">
              <button
                className="ghost-button"
                onClick={() => setPendingAction(null)}
                type="button"
              >
                取消
              </button>
              <button
                className="danger-button"
                data-testid="confirm-cache-cleanup"
                onClick={() => void confirmCleanup()}
                type="button"
              >
                <Trash2 size={16} />
                <span>确认清理</span>
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}

function CacheMetric({
  icon: Icon,
  label,
  value
}: {
  icon: typeof HardDrive;
  label: string;
  value: string;
}) {
  return (
    <article className="cache-metric">
      <Icon size={19} />
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  );
}

function formatBytes(value: number) {
  if (value < 1024) return `${value} B`;
  if (value < 1024 ** 2) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 ** 3) return `${(value / 1024 ** 2).toFixed(1)} MB`;
  return `${(value / 1024 ** 3).toFixed(2)} GB`;
}
