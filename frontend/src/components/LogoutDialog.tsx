import { Loader2, LogOut } from "lucide-react";

type LogoutDialogProps = {
  isLoggingOut: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export function LogoutDialog({ isLoggingOut, onCancel, onConfirm }: LogoutDialogProps) {
  return (
    <div className="modal-backdrop" role="presentation">
      <section
        aria-labelledby="logout-title"
        aria-modal="true"
        className="confirm-dialog"
        data-testid="logout-dialog"
        role="dialog"
      >
        <div>
          <p className="eyebrow">退出登录</p>
          <h2 id="logout-title">确定退出当前账号？</h2>
        </div>
        <p className="confirm-copy">当前播放会停止，阅读进度会保留，下次登录后可以继续。</p>
        <div className="confirm-actions">
          <button
            className="ghost-button"
            data-testid="logout-cancel"
            disabled={isLoggingOut}
            onClick={onCancel}
            type="button"
          >
            取消
          </button>
          <button
            className="confirm-button"
            data-testid="logout-confirm"
            disabled={isLoggingOut}
            onClick={onConfirm}
            type="button"
          >
            {isLoggingOut ? <Loader2 className="spin" size={16} /> : <LogOut size={16} />}
            <span>退出登录</span>
          </button>
        </div>
      </section>
    </div>
  );
}
