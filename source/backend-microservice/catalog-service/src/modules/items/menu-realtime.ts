import { Injectable, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { Server } from 'socket.io';
import { isCorsOriginAllowed } from '@common/utils/cors.util.js';

@Injectable()
export class MenuRealtime implements OnApplicationBootstrap, OnModuleDestroy {
  private io?: Server;

  constructor(private readonly adapter: HttpAdapterHost) {}

  onApplicationBootstrap() {
    this.io = new Server(this.adapter.httpAdapter.getHttpServer(), {
      path: '/socket.io/menu',
      transports: ['websocket'],
      serveClient: false,
      allowRequest: (req, accept) => accept(null, isCorsOriginAllowed(req.headers.origin, process.env.CORS_ORIGIN)),
    });
  }

  changed(itemId: number, isRemain: boolean) {
    this.io?.emit('menu:item-availability-changed', { itemId, isRemain });
  }

  onModuleDestroy() {
    this.io?.disconnectSockets(true);
  }
}
