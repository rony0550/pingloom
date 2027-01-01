import { Router } from 'express';

export function createHealthRouter(): Router {
  const router = Router();

  router.get('/', (req, res) => {
    res.status(200).json({
      success: true,
      data: {
        status: 'ok',
        service: 'relaydesk-api',
        phase: 'phase-1-foundation',
        timestamp: new Date().toISOString(),
      },
      requestId: req.requestId,
    });
  });

  return router;
}
