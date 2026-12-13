import type { PortableHttpContract } from '../../../protocols/contracts/http';
import { checkArtifacts, writeArtifacts, type ArtifactInputs } from '../../artifacts';
import { generateClient } from './generate';

async function plan(contract: PortableHttpContract): Promise<ArtifactInputs> {
  const { files } = await generateClient(contract);
  return {
    files,
    generator: 'tinfra-compiler-1',
    dependencies: { ajv: '8.17.1', typescriptGenerator: '15.0.4' },
    sources: contract.sources,
  };
}

export async function checkGenerated(
  contract: PortableHttpContract,
  directory: string,
): Promise<readonly string[]> {
  return checkArtifacts(await plan(contract), directory);
}

export async function writeGenerated(
  contract: PortableHttpContract,
  directory: string,
): Promise<void> {
  await writeArtifacts(await plan(contract), directory);
}
