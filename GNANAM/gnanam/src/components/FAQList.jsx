
export default function FAQList({ faqs }) {
  if (!faqs || faqs.length === 0) {
    return <p>ప్రశ్నలు లభించలేదు.</p>;
  }

  return (
    <div>
      {faqs.map((f, i) => (
        <div key={i} style={{
          alignItems:'bottom',
          border: '1px solid #0e0808',
          borderRadius: '8px',
          padding: '12px',
          marginBottom: '12px'
        }}>
          <h3 style={{ margin: '0 0 8px 0' }}>{f.question}</h3>
          <p style={{ margin: 0 }}>{f.answer}</p>
        </div>
      ))}
    </div>
  
  );
}
