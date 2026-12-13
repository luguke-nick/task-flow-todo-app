import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';

describe('TaskFlow Client UI', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('redirects signed-out visitors to the login screen and validates empty fields', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: 'Not authenticated.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    render(<App />);

    expect(await screen.findByRole('heading', { name: /welcome back/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^log in$/i }));

    expect(await screen.findByText(/email is required/i)).toBeInTheDocument();
    expect(screen.getByText(/password is required/i)).toBeInTheDocument();
  });

  it('renders lists and allows toggling items and filtering when authenticated', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method || 'GET';

      if (url === '/api/auth/me') {
        return new Response(
          JSON.stringify({
            user: { id: 'u1', email: 'demo@taskflow.app', displayName: 'Alex' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url === '/api/lists' && method === 'GET') {
        return new Response(
          JSON.stringify({
            lists: [
              {
                id: 'l1',
                name: 'Launch',
                position: 0,
                openCount: 1,
                totalCount: 2,
                createdAt: '2026-12-01T00:00:00Z',
                updatedAt: '2026-12-01T00:00:00Z',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url === '/api/lists/l1/items' && method === 'GET') {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: 'i1',
                listId: 'l1',
                text: 'Ship production build',
                isDone: false,
                dueDate: null,
                position: 0,
                createdAt: '2026-12-01T00:00:00Z',
                updatedAt: '2026-12-01T00:00:00Z',
              },
              {
                id: 'i2',
                listId: 'l1',
                text: 'Configure domain',
                isDone: true,
                dueDate: null,
                position: 1,
                createdAt: '2026-12-01T00:00:00Z',
                updatedAt: '2026-12-01T00:00:00Z',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url === '/api/items/i1' && method === 'PATCH') {
        return new Response(
          JSON.stringify({
            item: {
              id: 'i1',
              listId: 'l1',
              text: 'Ship production build',
              isDone: true,
              dueDate: null,
              position: 0,
              createdAt: '2026-12-01T00:00:00Z',
              updatedAt: '2026-12-01T00:00:00Z',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(JSON.stringify({ error: 'Unexpected call' }), { status: 500 });
    });

    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Launch' })).toBeInTheDocument();
    expect(await screen.findByText('Ship production build')).toBeInTheDocument();
    expect(screen.getByText('Configure domain')).toBeInTheDocument();

    const checkbox = screen.getByRole('checkbox', {
      name: /mark "ship production build" as done/i,
    });
    fireEvent.click(checkbox);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/items/i1',
        expect.objectContaining({ method: 'PATCH' })
      );
    });

    fireEvent.click(screen.getByRole('tab', { name: /open/i }));
    expect(await screen.findByText(/all caught up/i)).toBeInTheDocument();
  });
});
