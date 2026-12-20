import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Browser, testApp } from './helpers.ts';

const PUBLISHER = '0x09e34d4611Ab022b8AECf8067b534360b3475b5E';

describe('the hosted feed setting', () => {
  it('is absent until a feed is set, so the page offers no key', async () => {
    const { h } = testApp();
    const res = await new Browser(h).call('holderStatus');
    assert.equal(res.status, 200);
    assert.equal(res.body.feed, null);
  });

  it('gives the page the feed’s origin and its publisher', async () => {
    const { h } = testApp({
      ACCUARD_WEB_FEED_URL: 'https://feed.example/',
      ACCUARD_WEB_FEED_PUBLISHER: PUBLISHER,
    });
    const res = await new Browser(h).call('holderStatus');
    assert.deepEqual(res.body.feed, { url: 'https://feed.example', publisher: PUBLISHER });
  });

  it('refuses to start with half a setting, a plain-http feed, a path or a bad address', () => {
    const bad: Record<string, string>[] = [
      { ACCUARD_WEB_FEED_URL: 'https://feed.example' },
      { ACCUARD_WEB_FEED_PUBLISHER: PUBLISHER },
      { ACCUARD_WEB_FEED_URL: 'http://feed.example', ACCUARD_WEB_FEED_PUBLISHER: PUBLISHER },
      { ACCUARD_WEB_FEED_URL: 'https://feed.example/v1', ACCUARD_WEB_FEED_PUBLISHER: PUBLISHER },
      { ACCUARD_WEB_FEED_URL: 'feed.example', ACCUARD_WEB_FEED_PUBLISHER: PUBLISHER },
      { ACCUARD_WEB_FEED_URL: 'https://feed.example', ACCUARD_WEB_FEED_PUBLISHER: '0x1234' },
    ];
    for (const env of bad)
      assert.throws(() => testApp(env), /ACCUARD_WEB_FEED/, JSON.stringify(env));
  });
});
