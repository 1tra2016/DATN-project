'use client';

import { useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import { API_BASE_URL } from '@/lib/constants';

export function useMenuRealtime(reload: () => void): void {
  const ref = useRef(reload);
  useEffect(() => { ref.current = reload; });

  useEffect(() => {
    const socket = io(new URL(API_BASE_URL, window.location.href).origin, {
      path: '/socket.io/menu',
      transports: ['websocket'],
    });
    let timer: ReturnType<typeof setTimeout>;
    // Re-read the current filtered page, including changes missed while offline.
    const sync = () => {
      clearTimeout(timer);
      timer = setTimeout(() => ref.current(), 80);
    };
    socket.on('connect', sync);
    socket.on('menu:item-availability-changed', sync);
    return () => {
      clearTimeout(timer);
      socket.disconnect();
    };
  }, []);
}
