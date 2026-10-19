import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App';

vi.mock('./AccountPanel', () => ({ AccountPanel: () => null }));

describe('API connectivity status', () => {
  it('shows loading, then confirms a schema-valid response through the API proxy path', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'ok' })));
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);

    expect(screen.getByRole('status').textContent).toBe('Checking API…');
    expect(await screen.findByText('API connected')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith('/api/health', { signal: expect.any(AbortSignal) });
  });

  it.each([
    ['a network error', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['an HTTP error', () => Promise.resolve(new Response('{}', { status: 503 }))],
    ['an invalid contract', () => Promise.resolve(new Response('{"status":"down"}'))],
    ['malformed JSON', () => Promise.resolve(new Response('not JSON'))],
  ])('shows an unavailable state for %s', async (_label, response) => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(response));
    render(<App />);

    expect(await screen.findByText('API unavailable')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Check again' })).toBeTruthy();
  });

  it('recovers when the learner manually checks again', async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response('{"status":"ok"}'));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);

    await screen.findByText('API unavailable');
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));

    expect(await screen.findByText('API connected')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('stops waiting after five seconds when the API never responds', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn((_url: string, { signal }: RequestInit) => new Promise((_resolve, reject) => {
      signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
    })));
    render(<App />);

    await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });

    expect(screen.getByRole('status').textContent).toBe('API unavailable');
  });

  it('aborts the in-flight request on unmount', async () => {
    const fetchMock = vi.fn().mockImplementation(() => new Promise(() => {}));
    vi.stubGlobal('fetch', fetchMock);
    const { unmount } = render(<App />);
    const signal = fetchMock.mock.calls[0]?.[1].signal as AbortSignal;

    unmount();

    await waitFor(() => expect(signal.aborted).toBe(true));
  });
});
