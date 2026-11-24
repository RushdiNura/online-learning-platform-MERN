import api from './api';

// Instructor-side quiz management. (Students use progressService's getCourseQuizzes / submitQuiz.)

// Quizzes for a course WITH correct answers, for editing. Only the course's instructor or an admin may call this.
export const getManageQuizzes = async (courseId) => {
  const { data } = await api.get(`/quizzes/course/${courseId}/manage`);
  return data.quizzes;
};

export const createQuiz = async (payload) => {
  const { data } = await api.post('/quizzes', payload);
  return data.quiz;
};

export const updateQuiz = async (id, payload) => {
  const { data } = await api.put(`/quizzes/${id}`, payload);
  return data.quiz;
};

export const deleteQuiz = async (id) => {
  const { data } = await api.delete(`/quizzes/${id}`);
  return data;
};
