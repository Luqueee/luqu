import { compose } from '@luqu/compose';
import { luqu } from 'luqu';

// The explicit name keeps the generated type at .luqu/stack/infra.ts; luqu generate writes it.
const lq = luqu.use(compose('./compose.yaml', { name: 'stack' }));

export default lq;
