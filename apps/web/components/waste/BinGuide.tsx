import { BinBadge } from "./BinBadge";

/** Legend of the four bin colours the results use. Each colour comes with its symbol and Thai name. */
export function BinGuide() {
  return (
    <section className="bin-guide card" aria-labelledby="bin-guide-title">
      <h2 id="bin-guide-title" className="bin-guide__title">
        สีถังที่คุณจะเห็นในผล
      </h2>
      <p className="bin-guide__intro">ผลของแต่ละชิ้นบอกถังด้วยสี สัญลักษณ์ และชื่อถังเสมอ ชิ้นที่ต้องไปจุดรับจะมีปุ่มค้นหาจุดรับแยกให้</p>
      <ul className="bin-guide__list">
        <li>
          <BinBadge binCode="green" />
        </li>
        <li>
          <BinBadge binCode="yellow" />
        </li>
        <li>
          <BinBadge binCode="blue" />
        </li>
        <li>
          <BinBadge binCode="red" />
        </li>
      </ul>
    </section>
  );
}
