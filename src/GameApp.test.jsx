import { fireEvent, render, screen } from '@testing-library/react';
import GameApp from './GameApp';
import { selectedGameKey } from './util/gameStorage';

vi.mock('./games/MhwApp', () => {
    const MockMhwApp = () => <div>MHW workspace loaded</div>;
    return { default: MockMhwApp };
});

beforeEach(() => {
    localStorage.clear();
    window.history.replaceState({}, '', '/MHWBuilder/');
});

test('MHWA cannot mount the MHW workspace and switching back preserves user data', async() => {
    localStorage.setItem(selectedGameKey, 'mhwa');
    const saved = JSON.stringify([{ name: 'My MHW build' }]);
    localStorage.setItem('savedSets', saved);
    render(<GameApp />);
    expect(screen.getByRole('heading', { name: 'Monster Hunter Wilds Ascendance' })).toBeInTheDocument();
    expect(screen.queryByText('MHW workspace loaded')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continue with MHW' }));
    expect(await screen.findByText('MHW workspace loaded')).toBeInTheDocument();
    expect(localStorage.getItem('savedSets')).toBe(saved);
    expect(localStorage.getItem(selectedGameKey)).toBe('mhw');
    fireEvent.click(screen.getByRole('button', { name: /MHWA/ }));
    expect(screen.queryByText('MHW workspace loaded')).not.toBeInTheDocument();
    expect(localStorage.getItem('savedSets')).toBe(saved);
    expect(localStorage.getItem(selectedGameKey)).toBe('mhwa');
});
