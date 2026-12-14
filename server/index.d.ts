import type { Router } from 'express';

export function createBreachRouter(options?: {
  offline?: boolean;
  xposedOrNotBaseUrl?: string;
  now?: () => number;
}): Router;
