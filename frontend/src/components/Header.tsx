import type { Section } from "../sections";

type HeaderProps = {
  activeSection: Section;
};

export default function Header({ activeSection }: HeaderProps) {
  return (
    <header className="header">
      <div className="header__info">
        <p className="header__subtitle">Система агромониторинга</p>
        <h1 className="header__title">{activeSection}</h1>
      </div>
    </header>
  );
}
