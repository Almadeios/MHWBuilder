import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import games from './data/game-profiles.json';
import { getInitialGame, selectedGameKey } from './util/gameStorage';
import './GameApp.css';

const MhwApp = lazy(() => import('./games/MhwApp'));

export default function GameApp() {
    const [game, setGame] = useState(getInitialGame);
    const [notice, setNotice] = useState('');
    const switcherRef = useRef(null);
    useEffect(() => {
        const switcher = switcherRef.current;
        const updateHeight = () => {
            switcher.parentElement.style.setProperty('--game-switcher-height', `${switcher.getBoundingClientRect().height}px`);
        };
        updateHeight();
        if (typeof ResizeObserver === 'undefined') {
            window.addEventListener('resize', updateHeight);
            return () => window.removeEventListener('resize', updateHeight);
        }
        const observer = new ResizeObserver(updateHeight);
        observer.observe(switcher);
        return () => observer.disconnect();
    }, []);
    useEffect(() => {
        try { localStorage.setItem(selectedGameKey, game); setNotice(''); }
        catch { setNotice('Your selection could not be remembered on this device.'); }
    }, [game]);
    const selectGame = next => {
        if (next === game) { return; }
        const url = new URL(window.location.href);
        // Never send IDs from one game to the other through a shared URL.
        url.search = next === 'mhw' ? '' : '?game=mhwa';
        window.history.replaceState({}, '', url);
        setGame(next);
    };
    return <div className="game-shell">
        <section ref={switcherRef} className="game-switcher" aria-label="Game version">
            <div className="game-switcher-title"><strong>Choose your game</strong>
                <span>Separate equipment, builds and rules</span></div>
            <div className="game-options" role="group" aria-label="Select game">
                {Object.values(games).map(profile => <button key={profile.id} type="button"
                    aria-pressed={game === profile.id} onClick={() => selectGame(profile.id)}
                    title={profile.name}>
                    <strong>{profile.label}</strong>
                    <span>{profile.id === 'mhw' ? 'Base game' : 'Ascendance · In preparation'}</span>
                </button>)}
            </div>
            {notice && <p role="status">{notice}</p>}
        </section>
        {game === 'mhw' ? <Suspense fallback={<p className="game-loading" role="status">Loading MHW…</p>}>
            <MhwApp />
        </Suspense> : <main className="game-preparing">
            <span className="game-preparing-badge">MHWA · In preparation</span>
            <h1>Monster Hunter Wilds Ascendance</h1>
            <p>Build search will become available when Ascendance equipment data and rules are confirmed.</p>
            <ul>
                <li>Armor, weapons, skills and bonuses will have their own catalog.</li>
                <li>Charm generation will use confirmed Ascendance rules.</li>
                <li>Decoration compatibility with MHW has not been assumed.</li>
            </ul>
            <p>Your MHW builds, inventory, charms and blacklist remain in MHW.</p>
            <button type="button" onClick={() => selectGame('mhw')}>Continue with MHW</button>
        </main>}
    </div>;
}
