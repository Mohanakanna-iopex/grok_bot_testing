import { TaskTrackerApp } from '../components/TaskTrackerApp';
import styles from './page.module.css';

export default function HomePage() {
  return (
    <div className={styles.page}>
      <header>
        <h1>iOPEX Task Tracker</h1>
      </header>
      <TaskTrackerApp />
    </div>
  );
}
