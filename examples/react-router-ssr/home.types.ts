import type { WebClient, WebModels } from '@luqu/web';

export async function checkModelTypes(client: WebClient<WebModels['routerSite']>) {
  const home = await client.open('page-root');
  await home.text('element-heading-server-rendered-react-router');
}
