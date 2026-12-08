import worker from '../../worker/app.mjs';

export function onRequest(context) {
  return worker.fetch(context.request, context.env, context);
}
