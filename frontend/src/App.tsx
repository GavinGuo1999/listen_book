import { useEffect, useMemo, useState } from "react";

import { AppSidebar } from "./components/AppSidebar";
import { DeleteBookDialog } from "./components/DeleteBookDialog";
import { LogoutDialog } from "./components/LogoutDialog";
import { TtsSettingsDialog } from "./components/TtsSettingsDialog";
import { useAdminAudit } from "./hooks/useAdminAudit";
import { useAdminCache } from "./hooks/useAdminCache";
import { useAdminJobs } from "./hooks/useAdminJobs";
import { useAdminReview } from "./hooks/useAdminReview";
import { useAdminSystem } from "./hooks/useAdminSystem";
import { useAdminUsers } from "./hooks/useAdminUsers";
import { useAudioPlayer } from "./hooks/useAudioPlayer";
import { useAuth } from "./hooks/useAuth";
import { useBooks } from "./hooks/useBooks";
import { AdminReviewPage } from "./pages/AdminReviewPage";
import { AuthLoadingPage, LoginPage } from "./pages/LoginPage";
import { ReaderPage } from "./pages/ReaderPage";
import type { ReviewStatus } from "./review";
import type { BookSummary, TTSSettings } from "./types";

const PROCESSING_STATUSES = new Set(["uploaded", "parsing"]);

export function App() {
  const [currentPath, setCurrentPath] = useState(window.location.pathname);
  const [error, setError] = useState<string | null>(null);
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isTtsSettingsOpen, setIsTtsSettingsOpen] = useState(false);
  const auth = useAuth();
  const books = useBooks(setError);
  const player = useAudioPlayer(setError);
  const admin = useAdminReview(auth.currentUser?.is_admin ?? false, setError);
  const adminJobs = useAdminJobs(auth.currentUser?.is_admin ?? false, setError);
  const adminSystem = useAdminSystem(auth.currentUser?.is_admin ?? false, setError);
  const adminUsers = useAdminUsers(auth.currentUser?.is_admin ?? false, setError);
  const adminAudit = useAdminAudit(auth.currentUser?.is_admin ?? false, setError);
  const adminCache = useAdminCache(auth.currentUser?.is_admin ?? false, setError);

  const selectedBook = useMemo(
    () => books.books.find((book) => book.id === player.selectedBookId) ?? null,
    [books.books, player.selectedBookId]
  );
  const isAdminPage = currentPath === "/admin";

  function navigate(path: string, replace = false) {
    if (window.location.pathname === path) {
      setCurrentPath(path);
      return;
    }
    if (replace) {
      window.history.replaceState(null, "", path);
    } else {
      window.history.pushState(null, "", path);
    }
    setCurrentPath(path);
  }

  useEffect(() => {
    void (async () => {
      const user = await auth.bootstrap();
      if (user) {
        await books.refresh();
      } else {
        books.clear();
      }
    })();

    const handlePopState = () => setCurrentPath(window.location.pathname);
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    if (auth.isCheckingAuth) return;
    if (!auth.currentUser && currentPath !== "/login") {
      navigate("/login", true);
      return;
    }
    if (auth.currentUser && (currentPath === "/" || currentPath === "/login")) {
      navigate("/app", true);
      return;
    }
    if (auth.currentUser && currentPath === "/admin" && !auth.currentUser.is_admin) {
      navigate("/app", true);
    }
  }, [auth.currentUser, auth.isCheckingAuth, currentPath]);

  useEffect(() => {
    if (!selectedBook || !PROCESSING_STATUSES.has(selectedBook.status)) return;
    const intervalId = window.setInterval(async () => {
      const nextBooks = await books.refresh(false);
      const updatedBook = nextBooks.find((book) => book.id === selectedBook.id);
      if (updatedBook?.status === "ready") {
        await player.loadChapters(updatedBook.id);
      } else if (updatedBook?.status === "failed") {
        setError("书籍解析失败，请检查文件格式或稍后重试");
      }
    }, 2000);
    return () => window.clearInterval(intervalId);
  }, [selectedBook?.id, selectedBook?.status]);

  async function handleAuthSubmit(event: React.FormEvent<HTMLFormElement>) {
    const user = await auth.submit(event);
    if (!user) return;
    player.clear();
    navigate("/app", true);
    await books.refresh();
  }

  async function handleLogout() {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await auth.logout();
      books.clear();
      player.clear();
      setIsLogoutConfirmOpen(false);
      navigate("/login", true);
    } finally {
      setIsLoggingOut(false);
    }
  }

  async function handleUpload(file: File | undefined) {
    const book = await books.upload(file);
    if (book) player.selectUploadedBook(book);
  }

  async function handleDelete() {
    const deletedBookId = await books.confirmDelete();
    if (deletedBookId === player.selectedBookId) player.clear();
  }

  async function handleReview(book: BookSummary, status: ReviewStatus, note?: string) {
    const updatedBook = await admin.review(book, status, note);
    if (!updatedBook) return;
    books.setBooks((current) =>
      current.map((item) => (item.id === updatedBook.id ? updatedBook : item))
    );
    await books.refresh(false);
  }

  async function handleBatchReview(status: "approved" | "rejected") {
    const updatedBooks = await admin.batchReview(status);
    if (updatedBooks.length > 0) await books.refresh(false);
  }

  async function handleTtsSettingsSave(settings: TTSSettings) {
    const user = await auth.saveTtsSettings(settings);
    if (!user) return;
    player.resetAudioPreferences();
    setIsTtsSettingsOpen(false);
  }

  if (auth.isCheckingAuth) return <AuthLoadingPage />;

  if (!auth.currentUser || currentPath === "/login") {
    return (
      <LoginPage
        authError={auth.authError}
        authMode={auth.authMode}
        authPassword={auth.authPassword}
        authUsername={auth.authUsername}
        isSubmitting={auth.isAuthSubmitting}
        onModeChange={auth.setAuthMode}
        onPasswordChange={auth.setAuthPassword}
        onSubmit={handleAuthSubmit}
        onUsernameChange={auth.setAuthUsername}
      />
    );
  }

  return (
    <main className="app-shell" data-testid="app-shell">
      <AppSidebar
        books={books.books}
        currentUser={auth.currentUser}
        deletingBookId={books.deletingBookId}
        isAdminPage={isAdminPage}
        isLoadingBooks={books.isLoadingBooks}
        onDeleteBook={books.setBookPendingDelete}
        onLogout={() => setIsLogoutConfirmOpen(true)}
        onNavigate={navigate}
        onReviewBook={handleReview}
        onSelectBook={player.selectBook}
        onUpload={handleUpload}
        reviewingBookId={admin.reviewingBookId}
        selectedBookId={player.selectedBookId}
      />

      {isAdminPage ? (
        <AdminReviewPage
          audit={adminAudit}
          cache={adminCache}
          currentUser={auth.currentUser}
          error={error}
          jobs={adminJobs}
          onBatchReview={handleBatchReview}
          onReview={handleReview}
          onSelectBook={player.selectBook}
          review={admin}
          system={adminSystem}
          users={adminUsers}
        />
      ) : (
        <ReaderPage
          activePrefetchChapterId={player.activePrefetchChapterId}
          audioRef={player.audioRef}
          canMoveNextChapter={player.canMoveNextChapter}
          canMoveNextSentence={player.canMoveNextSentence}
          canMovePreviousChapter={player.canMovePreviousChapter}
          canMovePreviousSentence={player.canMovePreviousSentence}
          chapters={player.chapters}
          currentSentence={player.currentSentence}
          currentSentenceId={player.currentSentenceId}
          currentPositionLabel={player.currentPositionLabel}
          error={error}
          getChapterAudioProgress={player.getChapterAudioProgress}
          getSentenceAudioState={player.getSentenceAudioState}
          isGeneratingAudio={player.isGeneratingAudio}
          isLoadingChapters={player.isLoadingChapters}
          isPlaying={player.isPlaying}
          playbackNotice={player.playbackNotice}
          onAudioEnded={player.playNextSentence}
          onAudioPause={() => player.setIsPlaying(false)}
          onAudioPlay={() => player.setIsPlaying(true)}
          onMoveChapter={player.moveChapter}
          onMoveSentence={player.moveSentence}
          onOpenTtsSettings={() => setIsTtsSettingsOpen(true)}
          onPlayFrom={player.playFrom}
          onPrefetchChapter={player.prefetchChapter}
          onPrefetchSentences={player.prefetchSentences}
          onRefresh={books.refresh}
          onSleepTimerChange={player.setSleepTimer}
          onTogglePlayback={player.togglePlayback}
          selectedBook={selectedBook}
          sleepTimerLabel={player.sleepTimerLabel}
          sleepTimerOption={player.sleepTimerOption}
        />
      )}

      {books.bookPendingDelete ? (
        <DeleteBookDialog
          book={books.bookPendingDelete}
          deletingBookId={books.deletingBookId}
          onCancel={() => books.setBookPendingDelete(null)}
          onConfirm={handleDelete}
        />
      ) : null}

      {isLogoutConfirmOpen ? (
        <LogoutDialog
          isLoggingOut={isLoggingOut}
          onCancel={() => setIsLogoutConfirmOpen(false)}
          onConfirm={handleLogout}
        />
      ) : null}

      {isTtsSettingsOpen ? (
        <TtsSettingsDialog
          error={auth.ttsSettingsError}
          isSaving={auth.isTtsSettingsSaving}
          onCancel={() => setIsTtsSettingsOpen(false)}
          onSave={handleTtsSettingsSave}
          settings={{
            chinese_voice: auth.currentUser.tts_chinese_voice,
            english_voice: auth.currentUser.tts_english_voice,
            speed: auth.currentUser.tts_speed
          }}
        />
      ) : null}
    </main>
  );
}
