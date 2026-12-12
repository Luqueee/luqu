import { useState } from 'react';
import { CopyButton } from './CopyButton';
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockHeader,
  CodeBlockTitle,
} from './ui/code-block';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';

type File = { name: string; code: string; html: string };

function CompactFile({ file }: { file: File }) {
  return (
    <CodeBlock>
      <div className="flow-root">
        <CodeBlockActions className="float-end ms-2 me-3 mt-3">
          <CopyButton text={file.code} label="code" dark iconOnly />
        </CodeBlockActions>
        <CodeBlockContent html={file.html} />
      </div>
    </CodeBlock>
  );
}

export function CodeFiles({
  files,
  compact = false,
}: {
  files: [File, ...File[]];
  compact?: boolean;
}) {
  const [selected, setSelected] = useState(files[0].name);
  const file = files.find(({ name }) => name === selected) ?? files[0];
  if (compact && files.length === 1) return <CompactFile file={file} />;

  const copy = (
    <CodeBlockActions>
      <CopyButton key={file.name} text={file.code} label={file.name} dark />
    </CodeBlockActions>
  );

  return (
    <CodeBlock>
      {files.length === 1 ? (
        <>
          <CodeBlockHeader>
            <CodeBlockTitle>{file.name}</CodeBlockTitle>
            {copy}
          </CodeBlockHeader>
          <CodeBlockContent html={file.html} />
        </>
      ) : (
        <Tabs value={selected} onValueChange={setSelected}>
          <CodeBlockHeader>
            <TabsList aria-label="Example files">
              {files.map(({ name }) => (
                <TabsTrigger key={name} value={name} onClick={() => setSelected(name)}>
                  {name}
                </TabsTrigger>
              ))}
            </TabsList>
            {copy}
          </CodeBlockHeader>
          {files.map(({ name, html }) => (
            <TabsContent key={name} value={name}>
              <CodeBlockContent html={html} />
            </TabsContent>
          ))}
        </Tabs>
      )}
    </CodeBlock>
  );
}
