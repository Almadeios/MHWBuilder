import { Autocomplete, Chip, TextField } from '@mui/material';
import { useStorage } from '../hooks/StorageContext';
import { getJsonFromType } from '../util/tools';
import { armorNameFormat } from '../util/util';

export default function GearBlacklist() {
    const { fields, excludeArmor } = useStorage();
    const blacklist = fields.blacklistedArmor || [];
    const gear = { ...getJsonFromType('armor'), ...getJsonFromType('talisman') };
    (fields.customTalismans || []).forEach(charm => { gear[charm.name] = ['talisman']; });
    const options = Object.keys(gear).filter(name => !blacklist.includes(name)).sort();
    return <section className="search-section" aria-label="Gear blacklist">
        <div className="search-section-heading"><h2>Gear blacklist</h2>
            <span className="search-selection-count">{blacklist.length} excluded</span></div>
        <p className="search-section-description">
            Exclude equipment you cannot craft. You can exclude several pieces per slot, including charms.
            Click an equipment name in a result to exclude it. Remove an entry below to allow it again.
        </p>
        <Autocomplete options={options} value={null} blurOnSelect clearOnBlur
            getOptionLabel={name => armorNameFormat(name)}
            onChange={(_, name) => { if (name) { excludeArmor(name); } }}
            renderInput={params => <TextField {...params} label="Exclude armor or charm" size="small" />} />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
            {blacklist.map(name => <Chip key={name} label={armorNameFormat(name)}
                onDelete={() => excludeArmor(name)} />)}
        </div>
    </section>;
}
