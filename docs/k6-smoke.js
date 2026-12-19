import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:4000/api/v1';

export const options = {
  stages: [
    { duration: '30s', target: Number(__ENV.TARGET_VUS || 25) },
    { duration: '1m', target: Number(__ENV.TARGET_VUS || 25) },
    { duration: '15s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<400'],
  },
};

export default function () {
  const res = http.get(`${BASE_URL}/health`);
  check(res, {
    'status is 200': (r) => r.status === 200,
    'ok is true': (r) => r.json('ok') === true,
  });
  sleep(1);
}
