import { TaskTrackerApp } from '../components/TaskTrackerApp';
import { ThemeToggle } from '../components/ThemeToggle';
import styles from './page.module.css';

export default function HomePage() {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1>iOPEX Task Tracker</h1>
        <ThemeToggle />
      </header>
      <TaskTrackerApp />
    </div>
  );
}
