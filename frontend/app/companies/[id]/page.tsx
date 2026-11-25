import ClientPage from "@/components/admin/loader";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ClientPage name="company" id={id} />;
}
