export default function LegalStaticPage({ path, title }: { path: string; title: string }) {
  return <iframe title={title} src={path} className="fixed inset-0 h-full w-full border-0 bg-[#f4f6fb]" />;
}
