export function Placeholder({ titulo }: { titulo: string }) {
  return (
    <div className="px-[34px] pt-[31px]">
      <h1 className="text-[34px] leading-[49px] font-semibold text-nv-ink">{titulo}</h1>
    </div>
  );
}
