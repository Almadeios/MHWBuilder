import { fireEvent, render, screen, within } from '@testing-library/react';
import { StorageProvider } from '../hooks/StorageContext';
import GearBlacklist from './GearBlacklist';
import ElementalResistanceControls from './ElementalResistanceControls';

describe('persistent gear constraints', () => {
    beforeEach(() => {
        localStorage.clear();
        window.snackbar = { createSnackbar: vi.fn() };
    });
    it('shows and removes generated or deleted custom charms from the blacklist', () => {
        localStorage.setItem('blacklistedArmor', JSON.stringify(['Generated charm A', 'Deleted custom charm B']));
        render(<StorageProvider><GearBlacklist /></StorageProvider>);
        expect(screen.getByText('2 excluded')).toBeInTheDocument();
        const chip = screen.getByText('Generated charm A').closest('.MuiChip-root');
        fireEvent.click(within(chip).getByTestId('CancelIcon'));
        expect(JSON.parse(localStorage.getItem('blacklistedArmor'))).toEqual(['Deleted custom charm B']);
    });
    it('stores and clears a minimum while preserving other elements', () => {
        render(<StorageProvider><ElementalResistanceControls /></StorageProvider>);
        fireEvent.change(screen.getByLabelText('Dragon minimum'), { target: { value: '20' } });
        fireEvent.change(screen.getByLabelText('Fire minimum'), { target: { value: '0' } });
        expect(JSON.parse(localStorage.getItem('elementalResistances'))).toEqual({ Dragon: 20, Fire: 0 });
        fireEvent.change(screen.getByLabelText('Dragon minimum'), { target: { value: '' } });
        expect(JSON.parse(localStorage.getItem('elementalResistances'))).toEqual({ Fire: 0 });
    });
});
