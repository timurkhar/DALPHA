import styles from "./notifications.module.css";

export default function NotificationsLoading() {
  return (
    <div className={`page-content notifications-page ${styles.page}`} data-notification-state="pending">
      <section aria-label="DALPHA Notifications" className={styles.field}>
        <header className={`${styles.panel} ${styles.title}`}>
          <h1>Notifications</h1>
          <p>Updates about your own posts, rewards and payouts. Market events are in Feed.</p>
        </header>

        <section aria-label="Your notifications" className={`${styles.panel} ${styles.updates}`}>
          <div aria-live="polite" className={styles.updatesBody}>
            <p>Checking your sign-in. Your notifications appear here in a moment.</p>
          </div>
        </section>
      </section>
    </div>
  );
}
