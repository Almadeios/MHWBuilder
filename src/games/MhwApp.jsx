import App from '../App';
import { StorageProvider } from '../hooks/StorageContext';

// This entry owns the existing MHW catalog, optimizer and charm generator.
// MHWA must supply a separate entry and confirmed rules; never reuse this one.
export default function MhwApp() {
    return <StorageProvider><App /></StorageProvider>;
}
