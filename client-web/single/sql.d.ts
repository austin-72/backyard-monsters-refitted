declare module "*.sql" { const text: string; export default text; }
declare module "virtual:files" { const files: Record<string, string>; export default files; }
