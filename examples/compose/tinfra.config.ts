import { compose, tinfra } from 'tinfra';

// The explicit name keeps the generated type at .tinfra/stack/infra.ts; tinfra generate writes it.
const lq = tinfra.use(compose('./compose.yaml', { name: 'stack' }));

export default lq;
