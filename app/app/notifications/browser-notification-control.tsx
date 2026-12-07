"use client";

import { useCallback, useEffect, useState } from "react";
import {
  announceNotificationPreference,
  clearLegacyNotificationState,
  NOTIFICATION_ENABLED_KEY,
} from "./notification-delivery";
import styles from "./notifications.module.css";

type DeliveryState =
  | "checking"
  | "unsupported"
  | "default"
  | "denied"
  | "enabled"
  | "paused"
  | "error";

/**
 * Browser permission and the on/off preference for alerts. Personal
 * notifications are the only alert source; until they are delivered this
 * control keeps the permission and preference but polls nothing.
 */
export function BrowserNotificationControl() {
  const [state, setState] = useState<DeliveryState>("checking");

  const registerWorker = useCallback(async () => {
    return navigator.serviceWorker.register("/dalpha-notifications-sw.js", { scope: "/" });
  }, []);

  useEffect(() => {
    clearLegacyNotificationState();
    if (!("Notification" in window) || !("serviceWorker" in navigator)) {
      setState("unsupported");
      return;
    }
    if (Notification.permission === "denied") {
      setState("denied");
      return;
    }
    const stored = window.localStorage.getItem(NOTIFICATION_ENABLED_KEY) === "1";
    setState(
      Notification.permission === "granted"
        ? stored
          ? "enabled"
          : "paused"
        : "default",
    );
  }, []);

  async function enable() {
    if (!window.isSecureContext && window.location.hostname !== "localhost") {
      setState("error");
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      if (permission === "denied") {
        setState("denied");
        return;
      }
      if (permission !== "granted") {
        setState("paused");
        return;
      }
      const registration = await registerWorker();
      window.localStorage.setItem(NOTIFICATION_ENABLED_KEY, "1");
      announceNotificationPreference();
      setState("enabled");
      try {
        await registration.showNotification("DALPHA browser alerts enabled", {
          body: "Updates about your posts and rewards will appear here while DALPHA is open.",
          data: { href: "/notifications" },
          icon: "/icon.svg",
          tag: "dalpha-browser-alerts-enabled",
        });
      } catch {
        // Some browser automation and OS policies suppress the confirmation toast
        // even though permission and the worker registration are valid.
      }
    } catch {
      setState("error");
    }
  }

  function pause() {
    window.localStorage.setItem(NOTIFICATION_ENABLED_KEY, "0");
    announceNotificationPreference();
    setState("paused");
  }

  return (
    <section aria-label="Browser notification delivery" className={`${styles.panel} ${styles.alerts}`}>
      <div>
        <span className={styles.alertsHead}>
          <strong>Browser alerts</strong>
          <span aria-live="polite" className={styles.status} data-on={state === "enabled"}>{stateLabel(state)}</span>
        </span>
        <p>Personal updates while a DALPHA tab is open.</p>
      </div>
      {state === "enabled" ? (
        <button className={styles.pill} onClick={pause} type="button">Pause</button>
      ) : state === "denied" || state === "unsupported" ? (
        <span
          className={`${styles.pill} ${styles.pillStatic}`}
          title={state === "denied" ? "Allow notifications for this site in your browser settings." : "This browser does not support notifications."}
        >Unavailable</span>
      ) : (
        <button className={styles.pill} onClick={() => void enable()} type="button">Enable</button>
      )}
    </section>
  );
}

function stateLabel(state: DeliveryState): string {
  return {
    checking: "Checking",
    unsupported: "Not supported",
    default: "Off on this browser",
    denied: "Blocked in browser settings",
    enabled: "Enabled",
    paused: "Paused",
    error: "Needs a secure connection",
  }[state];
}
