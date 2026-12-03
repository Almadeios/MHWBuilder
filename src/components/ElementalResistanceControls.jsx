import { InputAdornment, TextField } from '@mui/material';
import { useStorage } from '../hooks/StorageContext';
import { ELEMENTS } from '../util/elementalResistance';

const ELEMENT_ICONS = {
    Fire: 'FIRE.png', Water: 'WATER.png', Thunder: 'THUNDER.png', Ice: 'ICE.avif', Dragon: 'DRAGON.png'
};

export default function ElementalResistanceControls() {
    const { fields, updateField } = useStorage();
    const targets = fields.elementalResistances || {};
    return <section className="search-section" aria-label="Elemental resistances">
        <div className="search-section-heading"><h2>Elemental resistances</h2></div>
        <p className="search-section-description">
            Set a minimum total resistance, such as Dragon 20. Leave blank for no minimum.
            Armor skills and available resistance jewels count toward these targets.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            {ELEMENTS.map(element => <TextField key={element} label={`${element} minimum`}
                type="number" size="small" value={targets[element] ?? ''} sx={{ width: { xs: '100%', sm: 180 } }}
                slotProps={{
                    htmlInput: { step: 1 },
                    input: {
                        startAdornment: <InputAdornment position="start">
                            <img
                                src={`${import.meta.env.BASE_URL}images/Elements/${ELEMENT_ICONS[element]}`}
                                alt="" aria-hidden="true"
                                style={{ width: 24, height: 24, objectFit: 'contain' }} />
                        </InputAdornment>
                    }
                }}
                onChange={event => {
                    const next = { ...targets };
                    if (event.target.value === '') {
                        delete next[element];
                    } else {
                        next[element] = Math.trunc(Number(event.target.value));
                    }
                    updateField('elementalResistances', next);
                }} />)}
        </div>
    </section>;
}
