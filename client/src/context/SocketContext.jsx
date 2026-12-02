import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext.jsx';

const SocketContext = createContext(null);

export const SocketProvider = ({ children }) => {
  const { user } = useAuth();
  const [socket, setSocket] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const [activityFeed, setActivityFeed] = useState([
    {
      id: 'init-1',
      text: 'Campus Event Ticketing live network initialized.',
      type: 'info',
      timestamp: new Date().toISOString()
    }
  ]);
  const [latestSeatUpdate, setLatestSeatUpdate] = useState(null);
  const [latestCheckIn, setLatestCheckIn] = useState(null);
  const [eventNotifications, setEventNotifications] = useState([]);
  const [eventToast, setEventToast] = useState(null);
  const eventNotificationsRef = useRef([]);
  const [notificationsLoadedFor, setNotificationsLoadedFor] = useState(null);

  useEffect(() => {
    // Socket.io auto-detects current host/port or connects to backend
    const s = io(window.location.origin, {
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 10,
      reconnectionDelay: 1000
    });

    s.on('connect', () => {
      console.log('⚡ Connected to Campus Event Ticketing WebSocket Server!');
      setIsConnected(true);
    });

    s.on('disconnect', () => {
      console.log('Disconnected from WebSocket');
      setIsConnected(false);
    });

    s.on('event:seat_updated', (data) => {
      setLatestSeatUpdate(data);
    });

    s.on('checkin:verified', (data) => {
      setLatestCheckIn(data);
    });

    s.on('activity:feed', (item) => {
      setActivityFeed((prev) => [
        {
          id: Math.random().toString(36).substr(2, 9),
          ...item
        },
        ...prev.slice(0, 19) // keep recent 20 activities
      ]);
    });

    setSocket(s);

    return () => {
      s.disconnect();
    };
  }, []);

  // Students receive live, in-app alerts for newly published events. Keep a
  // short per-account history so a refresh does not make the alert disappear.
  useEffect(() => {
    const accountId = user?._id || user?.id || user?.usn;
    const storageKey = accountId ? `campus-event-notifications:${accountId}` : null;

    if (user?.role !== 'student' || !storageKey) {
      eventNotificationsRef.current = [];
      setEventNotifications([]);
      setEventToast(null);
      setNotificationsLoadedFor(null);
      return undefined;
    }

    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
      const loaded = Array.isArray(saved) ? saved.slice(0, 10) : [];
      eventNotificationsRef.current = loaded;
      setEventNotifications(loaded);
    } catch {
      eventNotificationsRef.current = [];
      setEventNotifications([]);
    }
    setNotificationsLoadedFor(storageKey);

    if (notificationsLoadedFor !== storageKey) return undefined;

    if (!socket) return undefined;

    const onEventCreated = (event) => {
      const id = String(event?._id || event?.id || `${event?.title}-${event?.dateTime}`);
      const notification = {
        id,
        title: event?.title || 'A new campus event is available',
        venue: event?.venue || '',
        dateTime: event?.dateTime || '',
        createdAt: new Date().toISOString(),
        read: false
      };

      if (!eventNotificationsRef.current.some((item) => item.id === id)) {
        const next = [notification, ...eventNotificationsRef.current].slice(0, 10);
        eventNotificationsRef.current = next;
        setEventNotifications(next);
        localStorage.setItem(storageKey, JSON.stringify(next));
      }
      setEventToast(notification);
    };

    socket.on('event:created', onEventCreated);
    return () => socket.off('event:created', onEventCreated);
  }, [socket, user?._id, user?.id, user?.usn, user?.role, notificationsLoadedFor]);

  useEffect(() => {
    if (!eventToast) return undefined;
    const timeout = window.setTimeout(() => setEventToast(null), 7000);
    return () => window.clearTimeout(timeout);
  }, [eventToast]);

  const updateEventNotifications = (updater) => {
    const next = typeof updater === 'function' ? updater(eventNotificationsRef.current) : updater;
    eventNotificationsRef.current = next;
    setEventNotifications(next);
    const accountId = user?._id || user?.id || user?.usn;
    if (accountId) localStorage.setItem(`campus-event-notifications:${accountId}`, JSON.stringify(next));
  };

  return (
    <SocketContext.Provider
      value={{
        socket,
        isConnected,
        activityFeed,
        latestSeatUpdate,
        latestCheckIn,
        eventNotifications,
        eventToast,
        dismissEventToast: () => setEventToast(null),
        updateEventNotifications
      }}
    >
      {children}
    </SocketContext.Provider>
  );
};

export const useSocket = () => useContext(SocketContext);
