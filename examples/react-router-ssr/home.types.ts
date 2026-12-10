import type { WebClient, WebModels } from '@luqu/web';

export async function checkModelTypes(client: WebClient<WebModels['routerSite']>) {
  const home = await client.open('home');
  await home.text('heading');
}
