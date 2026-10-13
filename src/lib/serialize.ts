/**
 * Next.js Server Actions 및 React Server Components(RSC) 환경에서
 * MS SQL BigInt, Date 등의 타입을 클라이언트 컴포넌트로 전달 가능하도록 안전하게 직렬화합니다.
 */
export function serializeBigInt<T>(data: T): T {
  if (data === null || data === undefined) {
    return data;
  }
  return JSON.parse(
    JSON.stringify(data, (_, value) => {
      if (typeof value === "bigint") {
        return value.toString();
      }
      return value;
    })
  );
}
