import { createContext, useContext, useState, useCallback, useMemo } from "react";
import type { FC, ReactNode } from "react";

type Notification = {
  id: number;
  body: string;
  timeout?: number;
};

type NotificationsContextType = {
  notify: (body: string, timeout?: number) => void;
};

const NotificationsContext = createContext<NotificationsContextType>({
  notify: () => {},
});

let nextId = 0;

type Props = { children: ReactNode };

export const NotificationsProvider: FC<Props> = ({ children }) => {
  const [notifications, setNotifications] = useState<Notification[]>([]);

  const notify = useCallback((body: string, timeout = 5000) => {
    const id = nextId++;
    setNotifications((prev) => [...prev, { id, body, timeout }]);
    setTimeout(() => {
      setNotifications((prev) => prev.filter((n) => n.id !== id));
    }, timeout);
  }, []);

  const contextValue = useMemo<NotificationsContextType>(() => ({ notify }), [notify]);

  return (
    <NotificationsContext.Provider value={contextValue}>
      {children}
      <div
        style={{
          position: "fixed",
          bottom: 16,
          left: "50%",
          transform: "translateX(-50%)",
          zIndex: 9999,
          display: "flex",
          flexDirection: "column",
          gap: 8,
        }}
      >
        {notifications.map((n) => (
          <div
            key={n.id}
            style={{
              background: "#333",
              color: "#fff",
              padding: "12px 24px",
              borderRadius: 8,
              fontSize: 14,
            }}
          >
            {n.body}
          </div>
        ))}
      </div>
    </NotificationsContext.Provider>
  );
};

export const useNotifications = () => useContext(NotificationsContext);
