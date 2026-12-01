import { withoutQueryString } from './logger.params.js';

describe('withoutQueryString', () => {
  it('drops the query string and the parsed query from logged requests', () => {
    const logged = withoutQueryString({
      method: 'GET',
      url: '/lessons/abc/tutor?q=my%20private%20question',
      query: { q: 'my private question' },
    });

    expect(logged).toEqual({ method: 'GET', url: '/lessons/abc/tutor' });
  });

  it('leaves URLs without a query string alone', () => {
    expect(withoutQueryString({ url: '/graphql' })).toEqual({
      url: '/graphql',
    });
  });
});
